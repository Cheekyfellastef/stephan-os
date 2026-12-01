import { OPENCLAW_GATEWAY_APPROVED_PORT, OPENCLAW_GATEWAY_APPROVED_ENDPOINT } from './openClawGatewayStartup.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BATTLE_BRIDGE_PREFLIGHT_PROOF_COMMAND,
  OPENCLAW_GATEWAY_VERDICTS,
  projectOpenClawGatewayEndpoint,
  runBattleBridgePreflightVerifier,
  runVerificationHarness,
  runVerifier,
  validateVerifierResult,
} from './verificationHarness.mjs';

test('runner aggregates PASS checks into workspace proof emission', () => {
  const aggregate = runVerificationHarness({
    aggregateId: 'source-slice-proof',
    timestampUtc: '2026-07-01T00:00:00Z',
    verifiers: ['GitVerifier', 'BuildVerifier', 'BackendVerifier', 'FrontendVerifier', 'WorkerVerifier'],
    packets: {
      GitVerifier: { repoExists: true, branch: 'feature/verification-harness-v1', head: 'abc123', originMain: 'def456', repoClean: true, ahead: 1, behind: 0 },
      BuildVerifier: { buildPassed: true, script: 'npm run stephanos:build', artifactScope: 'source-only' },
      BackendVerifier: { backendHealthy: true, httpStatus: 200, endpoint: 'http://127.0.0.1:8787/api/health' },
      FrontendVerifier: { frontendHealthy: true, uiReality: 'present', browserProof: 'provided' },
      WorkerVerifier: { workerRunning: true, workerMode: 'read-only', taskState: 'ready' },
    },
  });

  assert.equal(aggregate.status, 'PASS');
  assert.equal(aggregate.overall, 'VERIFIED');
  assert.equal(aggregate.operatorNeeded, false);
  assert.equal(aggregate.workspaceMessage.eventKind, 'verification-result');
  assert.equal(aggregate.workspaceMessage.status, 'VERIFIED');
  assert.equal(aggregate.finalVerdict, 'VERIFICATION_HARNESS_PASS');
});

test('runner fails closed for unknown verifier names', () => {
  const result = runVerifier('ArbitraryShellVerifier', {}, { timestampUtc: '2026-07-01T00:00:00Z' });

  assert.equal(result.status, 'FAIL');
  assert.equal(result.reason, 'verifier name is not allowlisted');
  assert.equal(result.finalVerdict, 'UNKNOWN_VERIFIER_BLOCKED');
  assert.equal(validateVerifierResult(result).valid, true);
});

test('no success claim is valid without verifier evidence', () => {
  const result = runVerifier('BuildVerifier', { buildPassed: true }, { timestampUtc: '2026-07-01T00:00:00Z' });

  assert.equal(result.status, 'PASS');
  assert.notDeepEqual(result.evidence, []);
  assert.equal(validateVerifierResult({ ...result, evidence: [] }).errors.includes('missing-success-evidence'), true);
});

test('OpenClaw gateway verifier rejects readonly adapter even with HTTP 200', () => {
  const result = runVerifier('OpenClawGatewayVerifier', {
    endpoint: 'http://127.0.0.1:8790/health',
    httpStatus: 200,
    endpointIdentity: 'openclaw-readonly-adapter-stub',
    mode: 'readonly_status_only',
    executionAllowed: false,
    canExecute: false,
    safeRestartTarget: 'none',
  });

  assert.equal(result.status, 'FAIL');
  assert.equal(result.finalVerdict, OPENCLAW_GATEWAY_VERDICTS.READONLY_ADAPTER_ONLY);
});

test('OpenClaw gateway verifier accepts executable gateway fixture', () => {
  const result = runVerifier('OpenClawGatewayVerifier', {
    endpoint: 'http://127.0.0.1:18789/health',
    httpStatus: 200,
    endpointIdentity: 'openclaw-executable-gateway',
    canExecute: true,
    ownerProcess: 'node.exe',
    command: 'node.exe npm/node_modules/openclaw/dist/index.js gateway --port 18789',
    safeRestartTarget: 'OpenClaw Gateway',
    safeRestartTargetVerified: true,
  });

  assert.equal(result.status, 'PASS');
  assert.equal(result.finalVerdict, OPENCLAW_GATEWAY_VERDICTS.VERIFIED);
});

test('Battle Bridge preflight blocks with deterministic reasons', () => {
  const preflight = runBattleBridgePreflightVerifier({
    git: { repoExists: true, branch: 'main', head: '4f0bbb24', originMain: '4f0bbb24', repoClean: true, ahead: 0, behind: 0, expectedHead: true },
    backend: { backendHealthy: true, httpStatus: 200, endpoint: 'http://127.0.0.1:8787/api/health' },
    openClawGateway: { endpoint: 'http://127.0.0.1:8790/health', httpStatus: 200, endpointIdentity: 'openclaw-readonly-adapter-stub', mode: 'readonly_status_only', canExecute: false, safeRestartTarget: 'none' },
    worker: { workerRunning: true, workerMode: 'read-only', taskState: 'ready' },
    files: { filesPresent: true, sourcePresent: true, targetPluginSourcePresent: true },
    plugin: { pluginRuntimePresent: true, targetPluginSourcePresent: true },
    task: { taskReady: true, stephanosBackendTask: 'ready' },
  }, { timestampUtc: '2026-07-01T00:00:00Z' });

  assert.equal(preflight.status, 'FAIL');
  assert.equal(preflight.finalVerdict, 'BATTLE_BRIDGE_PREFLIGHT_BLOCKED');
  assert.equal(preflight.safeToBuild, false);
  assert.equal(preflight.blockingReasons.includes('OpenClaw readonly adapter cannot prove executable gateway readiness'), true);
});

test('Battle Bridge preflight passes only when all required evidence passes', () => {
  const preflight = runBattleBridgePreflightVerifier({
    git: { repoExists: true, branch: 'main', head: '4f0bbb24', originMain: '4f0bbb24', repoClean: true, ahead: 0, behind: 0, expectedHead: true },
    backend: { backendHealthy: true, httpStatus: 200, endpoint: 'http://127.0.0.1:8787/api/health' },
    openClawGateway: { endpoint: 'http://127.0.0.1:18789/health', httpStatus: 200, endpointIdentity: 'openclaw-executable-gateway', canExecute: true, command: 'node.exe npm/node_modules/openclaw/dist/index.js gateway --port 18789', safeRestartTarget: 'OpenClaw Gateway', safeRestartTargetVerified: true },
    worker: { workerRunning: true, workerMode: 'read-only', taskState: 'ready' },
    files: { filesPresent: true, sourcePresent: true, targetPluginSourcePresent: true },
    plugin: { pluginRuntimePresent: true, targetPluginSourcePresent: true },
    task: { taskReady: true, stephanosBackendTask: 'ready' },
  });

  assert.equal(preflight.status, 'PASS');
  assert.equal(preflight.finalVerdict, 'BATTLE_BRIDGE_PREFLIGHT_PASS');
  assert.equal(preflight.safeToInstall, true);
  assert.equal(BATTLE_BRIDGE_PREFLIGHT_PROOF_COMMAND, 'node --test shared/agents/verificationHarness*.test.mjs shared/agents/*Verifier*.test.mjs');
});

test('PR publication verifier passes only when GitHub PR, origin branch, local HEAD, and tested code agree', () => {
  const sha = '5d3412b26393fcfc4627bb0b1a1e942e3dac9651';
  const result = runVerifier('PRPublicationVerifier', {
    prNumber: 1444,
    headBranch: 'feature/battle-bridge-proof',
    expectedCommit: sha,
    remotePrHeadSha: sha,
    fetchedOriginBranchSha: sha,
    localHeadSha: sha,
    testedHeadSha: sha,
    prCommits: [sha],
  }, { timestampUtc: '2026-07-08T00:00:00Z' });

  assert.equal(result.status, 'PASS');
  assert.equal(result.finalVerdict, 'PR_PUBLICATION_VERIFIER_PASS');
  assert.equal(result.reason, '');
  assert.equal(result.evidence.includes('prNumber=1444'), true);
  assert.equal(result.evidence.includes(`remotePrHeadSha=${sha}`), true);
  assert.equal(result.evidence.includes('expectedCommitPresent=true'), true);
  assert.equal(validateVerifierResult(result).valid, true);
});

test('PR publication verifier fails closed for stale local or tested code', () => {
  const prSha = '5d3412b26393fcfc4627bb0b1a1e942e3dac9651';
  const staleSha = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
  const result = runVerifier('PRPublicationVerifier', {
    prNumber: 1444,
    headBranch: 'feature/battle-bridge-proof',
    expectedCommit: prSha,
    remotePrHeadSha: prSha,
    fetchedOriginBranchSha: prSha,
    localHeadSha: staleSha,
    testedHeadSha: staleSha,
    prCommits: [prSha],
  }, { timestampUtc: '2026-07-08T00:00:00Z' });

  assert.equal(result.status, 'BLOCKED');
  assert.equal(result.finalVerdict, 'PR_PUBLICATION_VERIFIER_BLOCKED');
  assert.equal(result.reason.includes('local-head-is-not-pr-head'), true);
  assert.equal(result.reason.includes('tested-code-is-not-pr-code'), true);
  assert.equal(validateVerifierResult(result).valid, true);
});

test('PR publication verifier blocks missing expected commit or stale origin branch', () => {
  const expected = '5d3412b26393fcfc4627bb0b1a1e942e3dac9651';
  const githubHead = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
  const result = runVerifier('PRPublicationVerifier', {
    prNumber: 1444,
    headBranch: 'feature/battle-bridge-proof',
    expectedCommit: expected,
    remotePrHeadSha: githubHead,
    fetchedOriginBranchSha: 'cccccccccccccccccccccccccccccccccccccccc',
    localHeadSha: githubHead,
    testedHeadSha: githubHead,
    prCommits: [githubHead],
  }, { timestampUtc: '2026-07-08T00:00:00Z' });

  assert.equal(result.status, 'BLOCKED');
  assert.equal(result.reason.includes('expected-commit-missing-from-pr'), true);
  assert.equal(result.reason.includes('pr-head-does-not-match-expected-commit'), true);
  assert.equal(result.reason.includes('origin-branch-stale-or-missing'), true);
});

function publicationGuardPacket(overrides = {}) {
  const sha = 'a'.repeat(40);
  return {
    prNumber: 1462,
    headBranch: 'codex/rebuild-prpublicationverifier-change-from-scratch',
    expectedCommit: sha,
    remotePrHeadSha: sha,
    fetchedOriginBranchSha: sha,
    localHeadSha: sha,
    testedHeadSha: sha,
    prCommits: [sha],
    ...overrides,
  };
}

const publicationGuardOptions = { timestampUtc: '2026-11-21T08:40:00Z' };

function expectPublicationBlocked(packet, reason, options = publicationGuardOptions) {
  const result = runVerifier('PRPublicationVerifier', packet, options);
  assert.equal(result.status, 'BLOCKED');
  assert.equal(result.finalVerdict, 'PR_PUBLICATION_VERIFIER_BLOCKED');
  assert.equal(result.reason.includes(reason), true, result.reason);
  assert.equal(validateVerifierResult(result).valid, true);
  return result;
}

test('PR publication constraints preserve absent-field callers and accept explicit read-only intent', () => {
  const packet = publicationGuardPacket();
  const constraints = {
    publishAllowed: false, publish: false, createPr: false, merge: false,
    targetExistingPr: true, expectedPr: '1462', expectedBranch: packet.headBranch,
  };
  for (const candidate of [packet, { ...packet, ...constraints }]) {
    const result = runVerifier('PRPublicationVerifier', candidate, publicationGuardOptions);
    assert.equal(result.status, 'PASS');
    assert.equal(validateVerifierResult(result).valid, true);
  }
  const result = runVerifier('PRPublicationVerifier', { ...packet, ...constraints }, {
    ...publicationGuardOptions, expectedPr: 1462, expectedBranch: packet.headBranch,
  });
  assert.equal(result.status, 'PASS');
  for (const field of ['targetExistingPr', 'publicationDisabled', 'expectedPrMatches', 'expectedBranchMatches']) {
    assert.equal(result.evidence.includes(`${field}=true`), true, field);
  }
});

test('PR publication verifier refuses every enabled or malformed publication intent flag', () => {
  for (const field of ['publishAllowed', 'publish', 'createPr', 'merge']) {
    for (const value of [true, undefined, null, 'true', 'false', 0, 1, {}, [], Symbol('invalid')]) {
      expectPublicationBlocked(publicationGuardPacket({ [field]: value }), 'publication-disabled');
    }
  }
});

test('PR publication verifier requires a true existing-PR constraint when supplied', () => {
  for (const value of [false, undefined, null, 'true', 0, 1, {}, [], Symbol('invalid')]) {
    expectPublicationBlocked(publicationGuardPacket({ targetExistingPr: value }), 'target-existing-pr-required');
  }
});

test('PR publication verifier validates packet and options expected identities without coercion', () => {
  const noCoercion = { toString() { throw new Error('Expected identity must not be coerced'); } };
  const cases = [
    ['expectedPr', 'pr-number-mismatch', [undefined, null, false, true, 0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, '', '01462', '1462junk', '1462.0', ' 1462 ', '0', '9999', {}, [], Symbol('invalid'), noCoercion]],
    ['expectedBranch', 'branch-mismatch', [undefined, null, false, true, 0, '', 'other-branch', {}, [], Symbol('invalid'), noCoercion]],
  ];
  for (const [field, reason, values] of cases) {
    for (const value of values) {
      expectPublicationBlocked(publicationGuardPacket({ [field]: value }), reason);
      expectPublicationBlocked(publicationGuardPacket(), reason, { ...publicationGuardOptions, [field]: value });
    }
  }
});

test('PR publication verifier rejects conflicting expected identities instead of selecting an override', () => {
  const packet = publicationGuardPacket({ expectedPr: 1462, expectedBranch: 'codex/rebuild-prpublicationverifier-change-from-scratch' });
  expectPublicationBlocked(packet, 'pr-number-mismatch', { ...publicationGuardOptions, expectedPr: 9999 });
  expectPublicationBlocked(packet, 'branch-mismatch', { ...publicationGuardOptions, expectedBranch: 'other-branch' });
  expectPublicationBlocked({ ...packet, expectedPr: null }, 'pr-number-mismatch', { ...publicationGuardOptions, expectedPr: 1462 });
  expectPublicationBlocked(packet, 'branch-mismatch', { ...publicationGuardOptions, expectedBranch: undefined });
});

test('PR publication optional constraints require own data fields and never execute accessors', () => {
  const fields = {
    publishAllowed: false, publish: false, createPr: false, merge: false,
    targetExistingPr: true, expectedPr: 1462,
    expectedBranch: publicationGuardPacket().headBranch,
  };
  let getterCalls = 0;
  for (const [field, value] of Object.entries(fields)) {
    const reason = field === 'expectedPr' ? 'pr-number-mismatch'
      : field === 'expectedBranch' ? 'branch-mismatch'
        : field === 'targetExistingPr' ? 'target-existing-pr-required' : 'publication-disabled';
    const packet = publicationGuardPacket();
    Object.defineProperty(packet, field, { get() { getterCalls += 1; return value; } });
    expectPublicationBlocked(packet, reason);
    const inherited = Object.assign(Object.create({ [field]: value }), publicationGuardPacket());
    expectPublicationBlocked(inherited, reason);
    if (field === 'expectedPr' || field === 'expectedBranch') {
      const options = { ...publicationGuardOptions };
      Object.defineProperty(options, field, { get() { getterCalls += 1; return value; } });
      expectPublicationBlocked(publicationGuardPacket(), reason, options);
    }
  }
  assert.equal(getterCalls, 0);
});

test('PR publication read-only constraints cannot bypass canonical head agreement', () => {
  const packet = publicationGuardPacket({
    publishAllowed: false, targetExistingPr: true,
    expectedPr: 1462, expectedBranch: 'codex/rebuild-prpublicationverifier-change-from-scratch',
  });
  for (const [field, reason] of [
    ['expectedCommit', 'pr-head-does-not-match-expected-commit'],
    ['remotePrHeadSha', 'pr-head-does-not-match-expected-commit'],
    ['fetchedOriginBranchSha', 'origin-branch-stale-or-missing'],
    ['localHeadSha', 'local-head-is-not-pr-head'],
    ['testedHeadSha', 'tested-code-is-not-pr-code'],
  ]) expectPublicationBlocked({ ...packet, [field]: 'b'.repeat(40) }, reason);

  const legacyOnly = {
    prNumber: 1462, branch: packet.headBranch, remoteHead: packet.remotePrHeadSha,
    expectedPr: 1462, expectedBranch: packet.headBranch,
    expectedRemoteHead: packet.remotePrHeadSha, targetExistingPr: true, publishAllowed: false,
  };
  expectPublicationBlocked(legacyOnly, 'pr-head-does-not-match-expected-commit');
});

test('PR publication guard failures remain blocked through the reusable harness aggregator', () => {
  const aggregate = runVerificationHarness({
    ...publicationGuardOptions,
    aggregateId: 'pr-publication-read-only',
    verifiers: ['PRPublicationVerifier'],
    packets: { PRPublicationVerifier: publicationGuardPacket({ merge: true }) },
  });
  assert.equal(aggregate.status, 'BLOCKED');
  assert.equal(aggregate.overall, 'BLOCKED');
  assert.equal(aggregate.checks[0].status, 'BLOCKED');
});


function gatewayObservation(overrides = {}) {
  return {
    endpoint: OPENCLAW_GATEWAY_APPROVED_ENDPOINT + '/health',
    endpointIdentity: 'openclaw-executable-gateway', httpStatus: 200, canExecute: true,
    command: 'node.exe npm/node_modules/openclaw/dist/index.js gateway --port ' + OPENCLAW_GATEWAY_APPROVED_PORT,
    safeRestartTarget: 'none', proofRefs: ['proof/fixture-gateway.json'], ...overrides,
  };
}

function completePreflightObservation(gateway = gatewayObservation()) {
  return {
    git: { repoClean: true, expectedHead: true },
    backend: { backendHealthy: true },
    openClawGateway: gateway,
    worker: { workerRunning: true },
    files: { filesPresent: true, sourcePresent: true },
    plugin: { pluginRuntimePresent: true },
    task: { taskReady: true },
  };
}

test('gateway endpoint projection accepts exact approved URL with absent or equivalent declared ports', () => {
  for (const endpointPort of [undefined, null, '', '  ', 18789, '18789', ' 18789 ', '018789']) {
    const packet = gatewayObservation({ endpointPort });
    const observed = projectOpenClawGatewayEndpoint(packet);
    assert.equal(observed.state, 'APPROVED', String(endpointPort));
    assert.equal(observed.port, OPENCLAW_GATEWAY_APPROVED_PORT);
    assert.equal(runVerifier('OpenClawGatewayVerifier', packet).status, 'PASS');
  }
});

test('gateway refuses malformed, conflicting, remote and path-port endpoint lookalikes', () => {
  const invalidPorts = [0, -1, 65536, 18789.5, NaN, Infinity, true, false, {}, [], '18789x', '18789.0', '1.8789e4', '+18789'];
  for (const endpointPort of invalidPorts) {
    const result = runVerifier('OpenClawGatewayVerifier', gatewayObservation({ endpointPort }));
    assert.notEqual(result.status, 'PASS', String(endpointPort));
    assert.equal(result.finalVerdict, OPENCLAW_GATEWAY_VERDICTS.INVALID_ENDPOINT);
    assert.equal(validateVerifierResult(result).valid, true);
  }
  for (const endpoint of [
    'http://127.0.0.1:18790/health', 'http://remote.example:18789/health',
    'http://localhost:18789/health', 'https://127.0.0.1:18789/health',
    'http://127.0.0.1:18790/path/18789', 'http://127.0.0.1:18789/not-health',
    'http://user@127.0.0.1:18789/health', 'http://127.0.0.1:18789/health?port=18789',
    'http://127.0.0.1:18789/health#18789', 'not a URL', 18789, {},
  ]) {
    assert.notEqual(runVerifier('OpenClawGatewayVerifier', gatewayObservation({ endpoint })).status, 'PASS');
  }
  assert.equal(projectOpenClawGatewayEndpoint(gatewayObservation({ endpointPort: 18790 })).state, 'CONFLICT');
});

test('port-only compatibility is observation and never proves the canonical endpoint host', () => {
  for (const endpoint of [undefined, null, '', ' ']) {
    const packet = gatewayObservation({ endpoint, endpointPort: '18789' });
    const state = projectOpenClawGatewayEndpoint(packet);
    assert.equal(state.approvedPort, true);
    assert.equal(state.approvedEndpoint, false);
    const result = runVerifier('OpenClawGatewayVerifier', packet);
    assert.equal(result.finalVerdict, OPENCLAW_GATEWAY_VERDICTS.ENDPOINT_UNPROVEN);
    const preflight = runBattleBridgePreflightVerifier(completePreflightObservation(packet));
    assert.equal(preflight.safeToInstall, false);
    assert.equal(preflight.safeToBuild, false);
    assert.equal(preflight.safeToRepair, false);
  }
});

test('readonly and observational gateway packets never mint executable verification', () => {
  const refusals = [
    { endpoint: 'http://127.0.0.1:8790/health' },
    { endpointPort: 8790 },
    { endpointIdentity: 'openclaw-readonly-adapter-stub' },
    { mode: 'readonly_status_only' },
  ];
  for (const delta of refusals) {
    for (const requiresExecution of [true, false]) {
      const packet = gatewayObservation({ ...delta, requiresExecution });
      assert.equal(runVerifier('OpenClawGatewayVerifier', packet).finalVerdict, OPENCLAW_GATEWAY_VERDICTS.READONLY_ADAPTER_ONLY);
      assert.equal(runBattleBridgePreflightVerifier(completePreflightObservation(packet)).safeToInstall, false);
    }
  }
  const observed = runVerifier('OpenClawGatewayVerifier', gatewayObservation({ requiresExecution: false }));
  assert.equal(observed.status, 'OBSERVED');
  assert.equal(observed.finalVerdict, OPENCLAW_GATEWAY_VERDICTS.OBSERVED_ONLY);
  const preflight = runBattleBridgePreflightVerifier(completePreflightObservation(gatewayObservation({ requiresExecution: false })));
  assert.equal(preflight.overall, 'OBSERVED');
  for (const key of ['safeToInstall', 'safeToBuild', 'safeToRepair']) assert.equal(preflight[key], false);
});

test('every missing or contradictory execution prerequisite blocks gateway and aggregate safety', () => {
  for (const delta of [
    { endpoint: undefined }, { endpointIdentity: undefined }, { httpStatus: undefined }, { httpStatus: '200' },
    { canExecute: undefined }, { canExecute: 'true' }, { command: undefined },
    { executionAllowed: false }, { executionAllowed: 'true' }, { requiresExecution: 'false' },
    { safeRestartTarget: 'OpenClaw Gateway', safeRestartTargetVerified: false },
  ]) {
    const packet = gatewayObservation(delta);
    const result = runVerifier('OpenClawGatewayVerifier', packet);
    assert.notEqual(result.status, 'PASS', JSON.stringify(delta));
    assert.equal(runBattleBridgePreflightVerifier(completePreflightObservation(packet)).safeToBuild, false);
    assert.equal(validateVerifierResult(result).valid, true);
  }
});

test('worker observations distinguish unknown, configured stopped, running and contradictory facts', () => {
  const cases = [
    [{}, 'WORKER_UNKNOWN', false],
    [{ workerConfigured: false }, 'WORKER_NOT_CONFIGURED', false],
    [{ workerConfigured: true }, 'WORKER_UNKNOWN', false],
    [{ workerConfigured: true, workerRunning: false }, 'WORKER_CONFIGURED_STOPPED', false],
    [{ workerRunning: false }, 'WORKER_STOPPED', false],
    [{ workerRunning: true }, 'WORKER_RUNNING', true],
    [{ workerConfigured: true, workerRunning: true }, 'WORKER_RUNNING', true],
    [{ workerConfigured: false, workerRunning: true }, 'WORKER_CONFLICT', false],
    [{ workerConfigured: 'true', workerRunning: true }, 'WORKER_INVALID_FACTS', false],
    [{ workerRunning: 'true' }, 'WORKER_INVALID_FACTS', false],
  ];
  for (const [packet, verdict, passes] of cases) {
    const result = runVerifier('WorkerVerifier', packet);
    assert.equal(result.finalVerdict, verdict);
    assert.equal(result.status === 'PASS', passes);
    assert.equal(validateVerifierResult(result).valid, true);
  }
});

test('plugin source, installation and loaded-runtime facts remain separate with explicit legacy conflicts', () => {
  const cases = [
    [{}, 'PLUGIN_RUNTIME_UNKNOWN', false],
    [{ targetPluginSourcePresent: true }, 'PLUGIN_RUNTIME_UNKNOWN', false],
    [{ pluginInstalled: true }, 'PLUGIN_RUNTIME_UNKNOWN', false],
    [{ pluginInstalled: false }, 'PLUGIN_RUNTIME_MISSING', false],
    [{ pluginInstalled: true, pluginRuntimeLoaded: false }, 'PLUGIN_RUNTIME_INSTALLED_NOT_LOADED', false],
    [{ pluginInstalled: true, pluginRuntimeLoaded: true }, 'PLUGIN_RUNTIME_LOADED', true],
    [{ pluginRuntimePresent: true }, 'PLUGIN_RUNTIME_LOADED', true],
    [{ pluginRuntimeLoaded: false, pluginRuntimePresent: true }, 'PLUGIN_RUNTIME_CONFLICT', false],
    [{ pluginRuntimeLoaded: true, pluginRuntimePresent: false }, 'PLUGIN_RUNTIME_CONFLICT', false],
    [{ pluginInstalled: false, pluginRuntimePresent: true }, 'PLUGIN_RUNTIME_CONFLICT', false],
    [{ pluginInstalled: 'true', pluginRuntimePresent: true }, 'PLUGIN_RUNTIME_INVALID_FACTS', false],
  ];
  for (const [packet, verdict, passes] of cases) {
    const result = runVerifier('PluginVerifier', packet);
    assert.equal(result.finalVerdict, verdict);
    assert.equal(result.status === 'PASS', passes);
    assert.equal(validateVerifierResult(result).valid, true);
  }
});

test('advisory aliases and copied verdicts cannot promote worker, plugin or gateway execution observations', () => {
  const aliases = [
    { processRunning: true, taskState: 'running', workerMode: 'running', queuePath: 'queue/ready' },
    { configured: true, installed: true, loaded: true, targetPluginSourcePresent: true },
    { status: 'PASS', finalVerdict: 'OPENCLAW_GATEWAY_VERIFIED', executionAllowed: true },
  ];
  for (const advisory of aliases) {
    for (const verifier of ['WorkerVerifier', 'PluginVerifier', 'OpenClawGatewayVerifier']) {
      assert.notEqual(runVerifier(verifier, advisory).status, 'PASS');
    }
    assert.notEqual(runVerifier('WorkerVerifier', { workerRunning: false, ...advisory }).status, 'PASS');
    assert.notEqual(runVerifier('PluginVerifier', { pluginInstalled: true, ...advisory }).status, 'PASS');
    const result = runVerifier('OpenClawGatewayVerifier', gatewayObservation({ endpoint: 'http://127.0.0.1:8790/health', ...advisory }));
    assert.notEqual(result.status, 'PASS');
  }
});

test('new packet classifiers preserve sanitized proof references and deterministic result schemas', () => {
  for (const verifier of ['WorkerVerifier', 'PluginVerifier', 'OpenClawGatewayVerifier']) {
    const packet = { proofRefs: ['proof/valid.json', '../private.json', '/absolute.json'] };
    const a = runVerifier(verifier, packet, { timestampUtc: '2026-12-01T00:00:00Z' });
    const b = runVerifier(verifier, packet, { timestampUtc: '2026-12-01T00:00:00Z' });
    assert.deepEqual(a, b);
    assert.deepEqual(a.proofRefs, ['proof/valid.json']);
    assert.equal(validateVerifierResult(a).valid, true);
    assert.notEqual(a.status, 'PASS');
  }
});


test('classifier boundaries accept ordinary JSON and null-prototype own-data observations', () => {
  for (const [name, facts] of [
    ['WorkerVerifier', { workerRunning: true }],
    ['PluginVerifier', { pluginRuntimePresent: true }],
    ['OpenClawGatewayVerifier', gatewayObservation()],
  ]) {
    for (const packet of [JSON.parse(JSON.stringify(facts)), Object.assign(Object.create(null), facts)]) {
      const result = runVerifier(name, packet, { durationMs: '42' });
      assert.equal(result.status, 'PASS');
      assert.equal(result.durationMs, 42);
      assert.equal(validateVerifierResult(result).valid, true);
    }
  }
});

test('inherited, array and proxy observations cannot promote classification or invoke traps', () => {
  for (const [name, facts] of [
    ['WorkerVerifier', { workerRunning: true }],
    ['PluginVerifier', { pluginRuntimePresent: true }],
    ['OpenClawGatewayVerifier', gatewayObservation()],
  ]) {
    let traps = 0;
    const proxy = new Proxy(facts, {
      get() { traps += 1; throw Error('must not read'); },
      getPrototypeOf() { traps += 1; throw Error('must not inspect'); },
      getOwnPropertyDescriptor() { traps += 1; throw Error('must not inspect'); },
    });
    for (const packet of [Object.create(facts), Object.assign([], facts), proxy]) {
      const result = runVerifier(name, packet);
      assert.notEqual(result.status, 'PASS');
      assert.equal(validateVerifierResult(result).valid, true);
    }
    assert.equal(traps, 0);
  }
});

test('authority accessors and object coercions never run or change endpoint identity between decision and output', () => {
  let reads = 0, coercions = 0;
  const changing = gatewayObservation();
  Object.defineProperty(changing, 'endpoint', { get() { reads += 1; return reads === 1 ? OPENCLAW_GATEWAY_APPROVED_ENDPOINT + '/health' : 'http://127.0.0.1:8790/health'; } });
  const result = runVerifier('OpenClawGatewayVerifier', changing);
  assert.notEqual(result.status, 'PASS');
  assert.equal(reads, 0);
  assert.equal(result.target, 'openclaw-gateway');
  assert.equal(projectOpenClawGatewayEndpoint(changing).approvedEndpoint, false);
  assert.equal(reads, 0);
  for (const field of ['endpointIdentity', 'command', 'endpoint', 'mode', 'safeRestartTarget']) {
    const value = { toString() { coercions += 1; return 'openclaw-executable-gateway'; } };
    assert.notEqual(runVerifier('OpenClawGatewayVerifier', gatewayObservation({ [field]: value })).status, 'PASS');
  }
  for (const [name, field] of [['WorkerVerifier', 'workerRunning'], ['PluginVerifier', 'pluginRuntimePresent']]) {
    const packet = {};
    Object.defineProperty(packet, field, { get() { reads += 1; return true; } });
    assert.notEqual(runVerifier(name, packet).status, 'PASS');
  }
  assert.equal(reads, 0);
  assert.equal(coercions, 0);
});

test('advisory accessors degrade without invocation and result data stays detached from caller mutations', () => {
  let reads = 0;
  const packet = gatewayObservation();
  Object.defineProperty(packet, 'timestampUtc', { get() { reads += 1; return 'fake'; } });
  Object.defineProperty(packet, 'durationMs', { get() { reads += 1; return 9; } });
  const refs = ['proof/snapshot.json'];
  Object.defineProperty(refs, '1', { get() { reads += 1; return 'proof/getter.json'; } });
  packet.proofRefs = refs;
  const options = {};
  Object.defineProperty(options, 'timestampUtc', { get() { reads += 1; return 'fake'; } });
  Object.defineProperty(options, 'durationMs', { get() { reads += 1; return 9; } });
  const result = runVerifier('OpenClawGatewayVerifier', packet, options);
  assert.equal(result.status, 'PASS');
  assert.equal(result.durationMs, 0);
  assert.equal(result.timestampUtc, 'pending');
  assert.deepEqual(result.proofRefs, ['proof/snapshot.json']);
  assert.equal(reads, 0);
  packet.endpoint = 'http://127.0.0.1:8790/health';
  refs[0] = 'proof/changed.json';
  assert.equal(result.target, OPENCLAW_GATEWAY_APPROVED_ENDPOINT + '/health');
  assert.deepEqual(result.proofRefs, ['proof/snapshot.json']);
});


test('revoked proxy packets refuse and revoked advisory references degrade without Array inspection', () => {
  const packet = Proxy.revocable({}, {});
  packet.revoke();
  for (const name of ['WorkerVerifier', 'PluginVerifier', 'OpenClawGatewayVerifier']) {
    assert.notEqual(runVerifier(name, packet.proxy).status, 'PASS');
  }
  const refs = Proxy.revocable([], {});
  refs.revoke();
  const result = runVerifier('OpenClawGatewayVerifier', gatewayObservation({ proofRefs: refs.proxy }));
  assert.equal(result.status, 'PASS');
  assert.deepEqual(result.proofRefs, []);
});
