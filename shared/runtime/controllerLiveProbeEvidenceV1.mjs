import { randomUUID } from 'node:crypto';

// Companion to the existing controller capability contract. The installed owner
// supplies bounded tool adapters and independent receipt readers. This module
// neither installs tools nor grants execution, source, or review authority.
export const CONTROLLER_LIVE_PROBE_CAPABILITIES = Object.freeze([
  'read', 'scoped-write', 'execute', 'review-handoff',
]);

const validId = value => typeof value === 'string'
  && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/.test(value);
const validRef = value => typeof value === 'string'
  && /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,255}$/.test(value);

export async function qualifyControllerLiveProbesV1({
  controllerId, runId, trigger, verifyInvocation, runProbe, verifyProbeReceipt,
} = {}) {
  const verified = [];
  const finish = (blocker = null, failedCapability = null) => Object.freeze({
    schemaVersion: 'stephanos.controller-live-probe-evidence.v1',
    controllerId: validId(controllerId) ? controllerId : null,
    runId: validId(runId) ? runId : null,
    trigger: ['manual', 'scheduled'].includes(trigger) ? trigger : null,
    state: blocker ? 'BLOCKED' : 'PROBES_VERIFIED',
    blocker,
    failedCapability,
    verified: Object.freeze([...verified]),
    scheduledQualified: !blocker && trigger === 'scheduled',
    // Neither this contract nor synthetic tests prove exhausted-meter access.
    exhaustedMeterQualified: false,
  });

  if (!validId(controllerId) || !validId(runId)
    || !['manual', 'scheduled'].includes(trigger)) {
    return finish('CONTROLLER_INVOCATION_IDENTITY_INVALID');
  }
  if ([verifyInvocation, runProbe, verifyProbeReceipt].some(fn => typeof fn !== 'function')) {
    return finish('CONTROLLER_LIVE_PROBE_ADAPTER_UNAVAILABLE');
  }

  const invocation = Object.freeze({ controllerId, runId, trigger });
  let witness;
  try {
    witness = await verifyInvocation(invocation);
  } catch {
    return finish('CONTROLLER_INVOCATION_VERIFICATION_FAILED');
  }
  if (witness?.state !== 'VERIFIED' || witness.controllerId !== controllerId
    || witness.runId !== runId || witness.trigger !== trigger
    || !validRef(witness.proofRef)) {
    return finish('CONTROLLER_INVOCATION_UNPROVEN');
  }

  for (const capability of CONTROLLER_LIVE_PROBE_CAPABILITIES) {
    const request = Object.freeze({ ...invocation, capability, challenge: randomUUID() });
    let result;
    try {
      // Existing owner must use a scoped, harmless, bounded canary. No automatic
      // retry: an exception may leave a mutation or handoff outcome unknown.
      result = await runProbe(request);
    } catch {
      return finish('CONTROLLER_PROBE_OUTCOME_UNKNOWN', capability);
    }
    const matches = value => value?.controllerId === controllerId
      && value.runId === runId && value.trigger === trigger
      && value.capability === capability && value.challenge === request.challenge;
    if (!matches(result) || result.state !== 'COMPLETED' || !validRef(result.proofRef)) {
      return finish('CONTROLLER_PROBE_NOT_COMPLETED', capability);
    }
    let receipt;
    try {
      receipt = await verifyProbeReceipt(request, result.proofRef);
    } catch {
      return finish('CONTROLLER_PROBE_RECEIPT_VERIFICATION_FAILED', capability);
    }
    if (!matches(receipt) || receipt.state !== 'VERIFIED'
      || receipt.proofRef !== result.proofRef
      || verified.some(item => item.proofRef === receipt.proofRef)) {
      return finish('CONTROLLER_PROBE_RECEIPT_UNPROVEN', capability);
    }
    verified.push(Object.freeze({ capability, proofRef: receipt.proofRef }));
  }
  return finish();
}
