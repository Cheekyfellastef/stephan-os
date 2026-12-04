import test from 'node:test';
import assert from 'node:assert/strict';
import { qualifyControllerLiveProbesV1, CONTROLLER_LIVE_PROBE_CAPABILITIES } from './controllerLiveProbeEvidenceV1.mjs';

// Synthetic adapters exercise the contract, not actual scheduler or tool access.
function fixture(overrides = {}) {
  const calls = [];
  const input = {
    controllerId: 'controller-1', runId: 'run-1', trigger: 'scheduled',
    verifyInvocation: async invocation => ({
      ...invocation, state: 'VERIFIED', proofRef: 'proof/invocation-1',
    }),
    runProbe: async request => {
      calls.push(request);
      return { ...request, state: 'COMPLETED', proofRef: 'proof/' + request.capability };
    },
    verifyProbeReceipt: async (request, proofRef) => ({
      ...request, proofRef, state: 'VERIFIED',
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
  assert.equal(result.blocker, 'CONTROLLER_PROBE_NOT_COMPLETED');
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
