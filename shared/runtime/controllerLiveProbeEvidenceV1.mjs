import { randomUUID } from 'node:crypto';

// The installed owner supplies trusted scheduler, policy, tool and receipt
// adapters. This module never installs tools or confers operating authority.
export const CONTROLLER_LIVE_PROBE_CAPABILITIES = Object.freeze([
  'read', 'scoped-write', 'execute', 'review-handoff',
]);

const validId = value => typeof value === 'string'
  && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/.test(value);
const validRef = value => typeof value === 'string'
  && /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,255}$/.test(value);
const validHead = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
const MAX_INVOCATION_AGE_MS = 5 * 60_000;
const MAX_RECEIPT_AGE_MS = 2 * 60_000;
const failureByState = new Map([
  ['TOOL_UNAVAILABLE', 'CONTROLLER_PROBE_TOOL_UNAVAILABLE'],
  ['AUTHORITY_DENIED', 'CONTROLLER_PROBE_AUTHORITY_DENIED'],
  ['FAILED', 'CONTROLLER_PROBE_FAILED'],
  ['ACCEPTED', 'CONTROLLER_PROBE_PENDING'],
  ['PENDING', 'CONTROLLER_PROBE_PENDING'],
  ['UNKNOWN', 'CONTROLLER_PROBE_OUTCOME_UNKNOWN'],
]);

function freshTimestamp(value, earliest, now) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) {
    return false;
  }
  const ms = Date.parse(value);
  return Number.isFinite(ms) && ms >= earliest && ms <= now
    && new Date(ms).toISOString() === value;
}

export async function qualifyControllerLiveProbesV1({
  controllerId, runId, trigger, verifyInvocation, resolveTrustedPolicy, runProbe, verifyProbeReceipt,
} = {}) {
  const verified = [];
  let scope = null;
  const finish = (blocker = null, failedCapability = null) => Object.freeze({
    schemaVersion: 'stephanos.controller-live-probe-evidence.v1',
    controllerId: validId(controllerId) ? controllerId : null,
    runId: validId(runId) ? runId : null,
    trigger: ['manual', 'scheduled'].includes(trigger) ? trigger : null,
    scope,
    state: blocker ? 'BLOCKED' : 'PROBES_VERIFIED',
    blocker,
    failedCapability,
    verified: Object.freeze([...verified]),
    scheduledQualified: !blocker && trigger === 'scheduled',
    exhaustedMeterQualified: false,
  });

  if (!validId(controllerId) || !validId(runId)
    || !['manual', 'scheduled'].includes(trigger)) {
    return finish('CONTROLLER_INVOCATION_IDENTITY_INVALID');
  }
  if ([verifyInvocation, resolveTrustedPolicy, runProbe, verifyProbeReceipt]
    .some(fn => typeof fn !== 'function')) {
    return finish('CONTROLLER_LIVE_PROBE_ADAPTER_UNAVAILABLE');
  }

  const invocation = Object.freeze({ controllerId, runId, trigger });
  const matchesInvocation = value => value?.controllerId === controllerId
    && value.runId === runId && value.trigger === trigger;
  let witness;
  try {
    witness = await verifyInvocation(invocation);
  } catch {
    return finish('CONTROLLER_INVOCATION_VERIFICATION_FAILED');
  }
  if (witness?.state !== 'VERIFIED' || !matchesInvocation(witness)
    || !validRef(witness.proofRef) || !validId(witness.roleId)
    || !validId(witness.runtimeId) || !validId(witness.toolTargetId)
    || !validHead(witness.sourceHead) || !validRef(witness.policyRef)) {
    return finish('CONTROLLER_INVOCATION_UNPROVEN');
  }

  const { roleId, runtimeId, toolTargetId, sourceHead, policyRef,
    proofRef: invocationProofRef, observedAt: invocationObservedAt } = witness;
  const freshInvocation = now => freshTimestamp(invocationObservedAt, now - MAX_INVOCATION_AGE_MS, now);
  if (!freshInvocation(Date.now())) return finish('CONTROLLER_INVOCATION_TIME_UNPROVEN');
  const binding = Object.freeze({
    ...invocation, roleId, runtimeId, toolTargetId, sourceHead, policyRef, invocationProofRef,
  });
  const matchesBinding = value => matchesInvocation(value)
    && value.roleId === roleId && value.runtimeId === runtimeId
    && value.toolTargetId === toolTargetId && value.sourceHead === sourceHead
    && value.policyRef === policyRef && value.invocationProofRef === invocationProofRef;

  // An adapter must resolve the authoritative policy by witnessed role/run,
  // not repeat caller-supplied capabilities or accept an unknown role.
  let policy;
  try {
    policy = await resolveTrustedPolicy(binding);
  } catch {
    return finish('CONTROLLER_ROLE_POLICY_VERIFICATION_FAILED');
  }
  if (policy?.state !== 'VERIFIED' || !matchesBinding(policy)
    || !['read-only', 'pipeline'].includes(policy.accessMode)
    || !Array.isArray(policy.requiredCapabilities)) {
    return finish('CONTROLLER_ROLE_POLICY_UNPROVEN');
  }
  const capabilities = [...policy.requiredCapabilities];
  if (!capabilities.length || new Set(capabilities).size !== capabilities.length
    || capabilities.some(capability => !CONTROLLER_LIVE_PROBE_CAPABILITIES.includes(capability))
    || (policy.accessMode === 'read-only' && capabilities.some(capability => capability !== 'read'))) {
    return finish('CONTROLLER_ROLE_POLICY_UNPROVEN');
  }
  scope = Object.freeze({ roleId, runtimeId, toolTargetId, sourceHead, policyRef,
    requiredCapabilities: Object.freeze(capabilities) });

  for (const capability of capabilities) {
    const issuedAt = Date.now();
    if (!freshInvocation(issuedAt)) return finish('CONTROLLER_INVOCATION_TIME_UNPROVEN', capability);
    const request = Object.freeze({ ...binding, capability, challenge: randomUUID() });
    let result;
    try {
      // No fallback/retry here. In particular, a raised exception may leave a
      // scoped mutation or handoff pending; only the existing owner reconciles it.
      result = await runProbe(request);
    } catch {
      return finish('CONTROLLER_PROBE_OUTCOME_UNKNOWN', capability);
    }
    const matches = value => matchesBinding(value) && value.capability === capability
      && value.challenge === request.challenge;
    if (!matches(result)) return finish('CONTROLLER_PROBE_RESULT_UNPROVEN', capability);
    if (result.state !== 'COMPLETED') {
      return finish(failureByState.get(result.state) ?? 'CONTROLLER_PROBE_RESULT_UNPROVEN', capability);
    }
    if (!validRef(result.proofRef)) return finish('CONTROLLER_PROBE_RESULT_UNPROVEN', capability);
    let receipt;
    try {
      receipt = await verifyProbeReceipt(request, result.proofRef);
    } catch {
      return finish('CONTROLLER_PROBE_RECEIPT_VERIFICATION_FAILED', capability);
    }
    if (!matches(receipt) || receipt.state !== 'VERIFIED'
      || receipt.proofRef !== result.proofRef || receipt.proofRef === invocationProofRef
      || verified.some(item => item.proofRef === receipt.proofRef)) {
      return finish('CONTROLLER_PROBE_RECEIPT_UNPROVEN', capability);
    }
    const now = Date.now();
    if (!freshInvocation(now)
      || !freshTimestamp(receipt.observedAt, Math.max(issuedAt, now - MAX_RECEIPT_AGE_MS), now)) {
      return finish('CONTROLLER_PROBE_RECEIPT_TIME_UNPROVEN', capability);
    }
    verified.push(Object.freeze({ capability, proofRef: receipt.proofRef, observedAt: receipt.observedAt }));
  }
  return finish();
}
