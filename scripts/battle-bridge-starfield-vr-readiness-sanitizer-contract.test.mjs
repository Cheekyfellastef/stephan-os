import assert from 'node:assert/strict';
import test from 'node:test';

import { createSanitizedMailboxReceiptProjection, serializeBoundedReceiptJson } from './battle-bridge-github-command-mailbox.mjs';
import { evaluateStarfieldVrLaunch, STARFIELD_VR_LAUNCH_SCHEMA } from '../shared/agents/starfieldVrLaunchPolicy.mjs';
import { hasUnsafeMailboxTelemetryText } from '../shared/agents/battleBridgeGitHubCommandMailbox.mjs';

const HEAD = 'a7c77126d301c955e349817a7937ce83eb19764c';

test('Starfield VR readiness sanitizer preserves explicit fail-closed launch authority', () => {
  const receipt = {
    schemaVersion: 'stephanos.battle-bridge-github-command-receipt.v1',
    requestId: 'starfield-vr-readiness-sanitizer-contract-0001',
    operation: 'READ_STARFIELD_VR_LAUNCH_READINESS',
    state: 'DONE',
    expectedHead: HEAD,
    result: {
      ok: true,
      verdict: 'COMMAND_EXECUTION_COMPLETE',
      operation: 'READ_STARFIELD_VR_LAUNCH_READINESS',
      requestId: 'starfield-vr-readiness-sanitizer-contract-0001',
      result: {
        ok: true,
        finalVerdict: 'STARFIELD_VR_LAUNCH_BLOCKED',
        expectedHead: HEAD,
        sourceHead: HEAD,
        launchReady: false,
        launchAllowed: false,
        providerMutationAllowed: false,
        blockers: ['STARFIELD_VR_PROFILE_MISSING'],
      },
    },
  };

  const projected = createSanitizedMailboxReceiptProjection(receipt);
  assert.equal(projected.operationResult.launchReady, false);
  assert.equal(projected.operationResult.launchAllowed, false);
  assert.equal(projected.operationResult.providerMutationAllowed, false);
  assert.equal(projected.operationResult.finalVerdict, 'STARFIELD_VR_LAUNCH_BLOCKED');
});

const AIR_LINK_BLOCKER = 'meta-air-link-session-not-active';
const EXPECTED_NATIVE_BLOCKERS = [
  AIR_LINK_BLOCKER,
  'verified-launch-evidence-missing',
  'evidence-packet-path-missing',
  'meta-openxr-runtime-not-selected-in-profile',
  'mutar-injection-proxy-not-declared',
];

function nativeBlockedReadinessFixture() {
  const game = { path: 'C:\\Games\\Starfield\\Starfield.exe', sha256: 'a'.repeat(64), exists: true };
  const loader = { path: 'C:\\Games\\Starfield\\openxr_loader.dll', sha256: 'b'.repeat(64), exists: true };
  const decision = evaluateStarfieldVrLaunch({
    schemaVersion: STARFIELD_VR_LAUNCH_SCHEMA, goal: 1591, workerGoal: 1595,
    status: 'ready', transport: 'meta-air-link', selectedProvider: 'mutar-openxr',
    game: { installationRoot: 'C:\\Games\\Starfield', launchExecutablePath: game.path, launchExecutableSha256: game.sha256 },
    provider: { files: [{ role: 'openxr-loader', path: loader.path, sha256: loader.sha256 }] },
    evidence: { verdict: 'STARFIELD_VR_PROVIDER_CACHE_VERIFIED', packetPath: '', verifiedAtUtc: '2026-12-03T12:57:00Z' },
  }, {
    platform: 'win32', gameLauncher: game, providerFiles: [loader],
    metaClient: { path: 'C:\\Program Files\\Oculus\\Support\\oculus-client\\Client.exe', exists: true },
    airLinkSession: { active: false, simulated: false },
    activeOpenXrRuntimePath: 'C:\\Program Files\\Oculus\\Support\\oculus-runtime\\oculus_openxr_64.json',
  }, { now: new Date('2026-12-03T12:57:26Z') });
  assert.deepEqual(decision.blockers, EXPECTED_NATIVE_BLOCKERS);
  const requestId = 'starfield-vr-readiness-air-link-contract-0001';
  return {
    schemaVersion: 'stephanos.battle-bridge-github-command-receipt.v1',
    requestId, operation: 'READ_STARFIELD_VR_LAUNCH_READINESS', state: 'DONE',
    expectedHead: HEAD, processSourceHead: HEAD,
    result: {
      ok: true, verdict: 'COMMAND_EXECUTION_COMPLETE',
      requestId, operation: 'READ_STARFIELD_VR_LAUNCH_READINESS',
      result: {
        ok: true, finalVerdict: 'STARFIELD_VR_LAUNCH_BLOCKED',
        expectedHead: HEAD, sourceHead: HEAD, selectedProvider: 'mutar-openxr',
        launchReady: false, launchAllowed: false, providerMutationAllowed: false,
        blockers: [...decision.blockers], warnings: [], receiptWritten: true,
        providerReadiness: [{
          provider: 'mutar-openxr', selectedProvider: 'mutar-openxr',
          verdict: 'STARFIELD_VR_LAUNCH_BLOCKED', launchReady: false,
          launchAllowed: false, receiptWritten: true, blockers: [...decision.blockers], warnings: [],
        }],
      },
    },
  };
}

function readinessProjections(receipt) {
  return [
    createSanitizedMailboxReceiptProjection(receipt).operationResult,
    JSON.parse(serializeBoundedReceiptJson(receipt)).result.result,
  ];
}

test('all five actual policy blockers survive both public readiness shapes and the provider matrix', () => {
  const receipt = nativeBlockedReadinessFixture();
  for (const result of readinessProjections(receipt)) {
    assert.deepEqual(result.blockers, EXPECTED_NATIVE_BLOCKERS);
    assert.deepEqual(result.providerReadiness[0].blockers, EXPECTED_NATIVE_BLOCKERS);
    assert.equal(result.launchReady, false);
    assert.equal(result.launchAllowed, false);
    assert.equal(result.providerMutationAllowed, false);
    assert.equal(result.providerReadiness[0].launchReady, false);
    assert.equal(result.providerReadiness[0].launchAllowed, false);
  }
  assert.equal(JSON.parse(serializeBoundedReceiptJson(receipt)).githubProjectionTruncated, false);
});

test('the exact readiness blocker exception never permits private session, token, path or general telemetry text', () => {
  const receipt = nativeBlockedReadinessFixture();
  const result = receipt.result.result;
  const privateCodes = [
    'private-session-123', 'session-id-123', 'meta-air-link-session-not-active:session-id-123',
    'meta-air-link-session-not-active-suffix', 'META-AIR-LINK-SESSION-NOT-ACTIVE',
    ' meta-air-link-session-not-active', 'meta-air-link-session-not-active ',
    'token-value-123', 'Bearer example-private-value',
    'C:\\Users\\Private\\evidence.json', '/private/evidence.json',
  ];
  result.blockers.push(...privateCodes);
  result.providerReadiness[0].blockers.push(...privateCodes);
  result.blocker = AIR_LINK_BLOCKER;
  result.warnings = [AIR_LINK_BLOCKER, ...privateCodes];
  result.providerReadiness[0].warnings = [AIR_LINK_BLOCKER, ...privateCodes];
  result.codexLastMessage = AIR_LINK_BLOCKER;
  assert.equal(hasUnsafeMailboxTelemetryText(AIR_LINK_BLOCKER), true, 'The global privacy filter remains unchanged.');
  for (const code of privateCodes) assert.equal(hasUnsafeMailboxTelemetryText(code), true);
  for (const output of readinessProjections(receipt)) {
    assert.deepEqual(output.blockers, EXPECTED_NATIVE_BLOCKERS);
    assert.deepEqual(output.providerReadiness[0].blockers, EXPECTED_NATIVE_BLOCKERS);
    assert.deepEqual(output.warnings, []);
    assert.deepEqual(output.providerReadiness[0].warnings, []);
    assert.equal(output.blocker, '');
    assert.equal(output.codexLastMessage, '');
    assert.equal(output.launchAllowed, false);
  }
});

test('the canonical blocker is not exempt outside an identity-matched Starfield readiness receipt', () => {
  for (const alter of [
    receipt => { receipt.operation = 'READ_DEPLOYMENT_STATUS'; receipt.result.operation = receipt.operation; },
    receipt => { receipt.result.operation = 'READ_DEPLOYMENT_STATUS'; },
    receipt => { receipt.result.requestId = 'another-readiness-request-0001'; },
    receipt => { receipt.schemaVersion = 'unknown-schema'; },
    receipt => { delete receipt.requestId; delete receipt.result.requestId; },
  ]) {
    const receipt = nativeBlockedReadinessFixture();
    alter(receipt);
    for (const output of readinessProjections(receipt)) {
      assert.deepEqual(output.blockers, EXPECTED_NATIVE_BLOCKERS.slice(1));
      assert.deepEqual(output.providerReadiness[0].blockers, EXPECTED_NATIVE_BLOCKERS.slice(1));
      assert.equal(output.launchAllowed, false);
    }
  }
});

