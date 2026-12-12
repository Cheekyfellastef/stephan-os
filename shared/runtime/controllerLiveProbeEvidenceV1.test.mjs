import test from 'node:test';
import assert from 'node:assert/strict';
import { qualifyControllerLiveProbesV1, CONTROLLER_LIVE_PROBE_CAPABILITIES } from './controllerLiveProbeEvidenceV1.mjs';

// Synthetic adapters exercise the contract, not actual scheduler or tool access.
function fixture(overrides = {}) {
  const calls = [];
  const witness = Object.freeze({
    roleId: 'test-builder', runtimeId: 'runtime-1', toolTargetId: 'target-1',
    sourceHead: 'a'.repeat(40), policyRef: 'policy/builder-1',
  });
  const input = {
    controllerId: 'controller-1', runId: 'run-1', trigger: 'scheduled',
    verifyInvocation: async invocation => ({
      ...invocation, ...witness, state: 'VERIFIED', proofRef: 'proof/invocation-1',
      observedAt: new Date().toISOString(),
    }),
    resolveTrustedPolicy: async binding => ({
      ...binding, state: 'VERIFIED', accessMode: 'pipeline',
      requiredCapabilities: CONTROLLER_LIVE_PROBE_CAPABILITIES,
    }),
    runProbe: async request => {
      calls.push(request);
      return { ...request, state: 'COMPLETED', proofRef: 'proof/' + request.capability };
    },
    verifyProbeReceipt: async (request, proofRef) => ({
      ...request, proofRef, state: 'VERIFIED', observedAt: new Date().toISOString(),
    }),
    ...overrides,
  };
  return { input, calls };
}

test('requires actual probe adapters, not a static capability inventory', async () => {
  const { input } = fixture({ runProbe: undefined });
  const result = await qualifyControllerLiveProbesV1(input);
  assert.equal(result.blocker, 'CONTROLLER_LIVE_PROBE_ADAPTER_UNAVAILABLE');
  assert.equal(result.scheduledQualified, false);
});

test('verified scheduled invocation requires four distinct completed and read-back canaries', async () => {
  const { input, calls } = fixture();
  const result = await qualifyControllerLiveProbesV1(input);
  assert.equal(result.state, 'PROBES_VERIFIED');
  assert.equal(result.scheduledQualified, true);
  assert.equal(result.exhaustedMeterQualified, false);
  assert.deepEqual(result.verified.map(x => x.capability), CONTROLLER_LIVE_PROBE_CAPABILITIES);
  assert.equal(new Set(calls.map(x => x.challenge)).size, 4);
});

test('manual success cannot qualify unattended execution', async () => {
  const { input } = fixture({ trigger: 'manual' });
  const result = await qualifyControllerLiveProbesV1(input);
  assert.equal(result.state, 'PROBES_VERIFIED');
  assert.equal(result.scheduledQualified, false);
});

test('rejects a manual witness for a scheduled claim without executing probes', async () => {
  const { input, calls } = fixture({
    verifyInvocation: async invocation => ({
      ...invocation, trigger: 'manual', state: 'VERIFIED', proofRef: 'proof/manual',
    }),
  });
  assert.equal((await qualifyControllerLiveProbesV1(input)).blocker, 'CONTROLLER_INVOCATION_UNPROVEN');
  assert.equal(calls.length, 0);
});

test('accepted dispatch is not a completed probe', async () => {
  const { input } = fixture({
    runProbe: async request => ({ ...request, state: 'ACCEPTED', proofRef: 'proof/accepted' }),
  });
  const result = await qualifyControllerLiveProbesV1(input);
  assert.equal(result.blocker, 'CONTROLLER_PROBE_PENDING');
  assert.equal(result.failedCapability, 'read');
  assert.equal(result.scheduledQualified, false);
});

test('rejects a wrong-run or wrong-challenge receipt', async () => {
  for (const mismatch of [{ runId: 'old-run' }, { challenge: 'old-challenge' }]) {
    const { input } = fixture({
      verifyProbeReceipt: async (request, proofRef) => ({
        ...request, proofRef, state: 'VERIFIED', ...mismatch,
      }),
    });
    assert.equal((await qualifyControllerLiveProbesV1(input)).blocker, 'CONTROLLER_PROBE_RECEIPT_UNPROVEN');
  }
});

test('tool exception fails closed and does not retry an unknown write outcome', async () => {
  const calls = [];
  const { input } = fixture({
    runProbe: async request => {
      calls.push(request.capability);
      if (request.capability === 'scoped-write') throw new Error('unknown outcome');
      return { ...request, state: 'COMPLETED', proofRef: 'proof/read' };
    },
  });
  const result = await qualifyControllerLiveProbesV1(input);
  assert.equal(result.blocker, 'CONTROLLER_PROBE_OUTCOME_UNKNOWN');
  assert.equal(result.failedCapability, 'scoped-write');
  assert.equal(result.scheduledQualified, false);
  assert.deepEqual(calls, ['read', 'scoped-write']);
});

test('a proof read failure is not silently ignored', async () => {
  const { input } = fixture({ verifyProbeReceipt: async () => { throw new Error('unavailable'); } });
  assert.equal((await qualifyControllerLiveProbesV1(input)).blocker, 'CONTROLLER_PROBE_RECEIPT_VERIFICATION_FAILED');
});

test('one receipt cannot be reused for every capability', async () => {
  const { input } = fixture({
    runProbe: async request => ({ ...request, state: 'COMPLETED', proofRef: 'proof/reused' }),
  });
  const result = await qualifyControllerLiveProbesV1(input);
  assert.equal(result.blocker, 'CONTROLLER_PROBE_RECEIPT_UNPROVEN');
  assert.equal(result.failedCapability, 'scoped-write');
});

test('a read-only role calls only read regardless of caller capability claims', async () => {
  const { input, calls } = fixture({
    controllerId: 'read-only-guardian',
    roleId: 'builder',
    requiredCapabilities: CONTROLLER_LIVE_PROBE_CAPABILITIES,
    resolveTrustedPolicy: async binding => ({
      ...binding, state: 'VERIFIED', accessMode: 'read-only', requiredCapabilities: ['read'],
    }),
  });
  const r = await qualifyControllerLiveProbesV1(input);
  assert.equal(r.scheduledQualified, true);
  assert.deepEqual(r.scope.requiredCapabilities, ['read']);
  assert.deepEqual(calls.map(x => x.capability), ['read']);
});

test('no probes if trust policy is absent, unverified, misbound or exceeds role', async () => {
  for (const adapter of [
    undefined,
    async () => null,
    async () => { throw Error('no policy backend'); },
    async binding => ({
      ...binding, state: 'VERIFIED', roleId: 'wrong-role',
      accessMode: 'pipeline', requiredCapabilities: ['read'],
    }),
    async binding => ({
      ...binding, state: 'VERIFIED', accessMode: 'read-only',
      requiredCapabilities: ['read', 'execute'],
    }),
    async binding => ({
      ...binding, state: 'VERIFIED', accessMode: 'pipeline', requiredCapabilities: ['read', 'read'],
    }),
  ]) {
    const { input, calls } = fixture({ resolveTrustedPolicy: adapter });
    const r = await qualifyControllerLiveProbesV1(input);
    assert.equal(r.scheduledQualified, false);
    assert.equal(calls.length, 0);
  }
});

test('preserves distinct blocked states, with no later probe or receipt readback', async () => {
  for (const [state, suffix] of [
    ['TOOL_UNAVAILABLE', 'TOOL_UNAVAILABLE'], ['AUTHORITY_DENIED', 'AUTHORITY_DENIED'],
    ['FAILED', 'FAILED'], ['PENDING', 'PENDING'], ['UNKNOWN', 'OUTCOME_UNKNOWN'],
  ]) {
    const calls = [];
    const { input } = fixture({
      runProbe: async request => { calls.push(request.capability); return { ...request, state }; },
      verifyProbeReceipt: async () => { calls.push('unexpected receipt'); },
    });
    const r = await qualifyControllerLiveProbesV1(input);
    assert.equal(r.blocker, 'CONTROLLER_PROBE_' + suffix);
    assert.deepEqual(calls, ['read']);
  }
});

test('missing, stale, future and invalid invocation times never execute a probe', async () => {
  for (const observedAt of [
    undefined, '2020-01-01T00:00:00.000Z',
    new Date(Date.now() + 60_000).toISOString(), '2026-02-30T00:00:00.000Z',
  ]) {
    const { input, calls } = fixture();
    const verify = input.verifyInvocation;
    input.verifyInvocation = async x => ({ ...await verify(x), observedAt });
    const r = await qualifyControllerLiveProbesV1(input);
    assert.equal(r.blocker, 'CONTROLLER_INVOCATION_TIME_UNPROVEN');
    assert.equal(calls.length, 0);
  }
});

test('terminal receipts must postdate the challenge and not come from the future', async () => {
  for (const observedAt of [
    undefined, new Date(Date.now() - 5_000).toISOString(),
    new Date(Date.now() + 60_000).toISOString(),
  ]) {
    const { input } = fixture();
    const readback = input.verifyProbeReceipt;
    input.verifyProbeReceipt = async (...args) => ({ ...await readback(...args), observedAt });
    assert.equal((await qualifyControllerLiveProbesV1(input)).blocker,
      'CONTROLLER_PROBE_RECEIPT_TIME_UNPROVEN');
  }
});

test('a receipt must bind the role, installed runtime, tool target, source and policy', async () => {
  for (const mismatch of [
    { roleId: 'wrong' }, { runtimeId: 'another' }, { toolTargetId: 'different' },
    { sourceHead: 'b'.repeat(40) }, { policyRef: 'policy/other' },
    { invocationProofRef: 'proof/other-invocation' },
  ]) {
    const { input } = fixture();
    const readback = input.verifyProbeReceipt;
    input.verifyProbeReceipt = async (...args) => ({ ...await readback(...args), ...mismatch });
    assert.equal((await qualifyControllerLiveProbesV1(input)).blocker,
      'CONTROLLER_PROBE_RECEIPT_UNPROVEN');
  }
});

test('a typed denial from the wrong runtime is not accepted as evidence', async () => {
  const { input } = fixture({
    runProbe: async request => ({ ...request, state: 'AUTHORITY_DENIED', runtimeId: 'wrong' }),
  });
  assert.equal((await qualifyControllerLiveProbesV1(input)).blocker,
    'CONTROLLER_PROBE_RESULT_UNPROVEN');
});

test('a probe cannot reuse the invocation proof as independent receipt', async () => {
  const { input } = fixture({
    runProbe: async request => ({ ...request, state: 'COMPLETED', proofRef: request.invocationProofRef }),
  });
  assert.equal((await qualifyControllerLiveProbesV1(input)).blocker,
    'CONTROLLER_PROBE_RECEIPT_UNPROVEN');
});
