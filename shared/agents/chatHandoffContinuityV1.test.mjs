import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CHAT_HANDOFF_FAST_RELAY_HEARTBEAT_MAX_AGE_MS,
  projectChatHandoffContinuity,
} from './chatHandoffContinuityV1.mjs';

const NOW = Date.parse('2026-10-03T18:50:00.000Z');

function relay(overrides = {}) {
  return {
    daemonHealthy: true,
    carrierHealthy: true,
    heartbeatAtUtc: new Date(NOW - 5_000).toISOString(),
    deliveryState: 'FAST_ACTIVE',
    scheduledMailboxFallbackExpected: true,
    ...overrides,
  };
}

function project(sovereignRelay) {
  return projectChatHandoffContinuity({
    directHandoffStatus: 'REJECTED',
    localSovereignCommanderAvailable: false,
    scheduledMailboxAvailable: true,
    tailscalePrivateAvailable: true,
    sovereignRelay,
  }, { nowMs: NOW });
}

test('fresh healthy Sovereign Relay fast evidence wins over slower fallbacks', () => {
  const result = project(relay());
  assert.equal(result.selectedRoute, 'SOVEREIGN_RELAY_FAST_CARRIER');
  assert.equal(result.relayHeartbeatCurrent, true);
  assert.equal(result.relayCarrierHealthy, true);
  assert.equal(result.relayHeartbeatAgeMs, 5_000);
});

test('stale relay heartbeat cannot suppress the scheduled mailbox fallback', () => {
  const result = project(relay({
    heartbeatAtUtc: new Date(NOW - CHAT_HANDOFF_FAST_RELAY_HEARTBEAT_MAX_AGE_MS - 1).toISOString(),
  }));
  assert.equal(result.selectedRoute, 'SCHEDULED_GITHUB_MAILBOX');
  assert.equal(result.relayHeartbeatCurrent, false);
});

test('FAST_CHECKING requires proven carrier health before it is selected', () => {
  const blocked = project(relay({ deliveryState: 'FAST_CHECKING', carrierHealthy: false }));
  assert.equal(blocked.selectedRoute, 'SCHEDULED_GITHUB_MAILBOX');
  assert.equal(blocked.relayCarrierHealthy, false);

  const ready = project(relay({ deliveryState: 'FAST_CHECKING', carrierHealthy: true }));
  assert.equal(ready.selectedRoute, 'SOVEREIGN_RELAY_FAST_CARRIER');
});

test('missing or future-dated heartbeat evidence fails closed to a proven fallback', () => {
  for (const heartbeatAtUtc of ['', new Date(NOW + 1).toISOString()]) {
    const result = project(relay({ heartbeatAtUtc }));
    assert.equal(result.selectedRoute, 'SCHEDULED_GITHUB_MAILBOX');
    assert.equal(result.relayHeartbeatCurrent, false);
  }
});

test('stale relay expectation cannot outrank a separately proven Tailscale route', () => {
  const result = projectChatHandoffContinuity({
    directHandoffStatus: 'REJECTED',
    localSovereignCommanderAvailable: false,
    scheduledMailboxAvailable: false,
    tailscalePrivateAvailable: true,
    sovereignRelay: relay({
      heartbeatAtUtc: new Date(NOW - CHAT_HANDOFF_FAST_RELAY_HEARTBEAT_MAX_AGE_MS - 1).toISOString(),
      deliveryState: 'FALLBACK_COVERED',
      scheduledMailboxFallbackExpected: true,
    }),
  }, { nowMs: NOW });

  assert.equal(result.relayHeartbeatCurrent, false);
  assert.equal(result.selectedRoute, 'TAILSCALE_PRIVATE');
});

test('shared-guard stall cannot make scheduled mailbox available by expectation alone', () => {
  const stalled = relay({
    carrierHealthy: false,
    deliveryState: 'RECOVERING',
    cycleInFlight: true,
    fastCycleStalled: true,
    scheduledMailboxFallbackExpected: true,
  });
  const blocked = projectChatHandoffContinuity({
    directHandoffStatus: 'REJECTED',
    localSovereignCommanderAvailable: false,
    scheduledMailboxAvailable: false,
    tailscalePrivateAvailable: false,
    sovereignRelay: stalled,
  }, { nowMs: NOW });
  assert.equal(blocked.selectedRoute, 'HOLD_NO_ADMITTED_TRANSPORT');
  assert.equal(blocked.duplicateDispatchAllowed, false);

  const proved = projectChatHandoffContinuity({
    directHandoffStatus: 'REJECTED',
    localSovereignCommanderAvailable: false,
    scheduledMailboxAvailable: true,
    tailscalePrivateAvailable: false,
    sovereignRelay: stalled,
  }, { nowMs: NOW });
  assert.equal(proved.selectedRoute, 'SCHEDULED_GITHUB_MAILBOX');
});

test('FALLBACK_COVERED without independently proven scheduled pickup does not authorize route selection', () => {
  const result = projectChatHandoffContinuity({
    directHandoffStatus: 'REJECTED',
    localSovereignCommanderAvailable: false,
    scheduledMailboxAvailable: false,
    tailscalePrivateAvailable: true,
    sovereignRelay: relay({
      carrierHealthy: false,
      deliveryState: 'FALLBACK_COVERED',
      scheduledMailboxFallbackExpected: true,
    }),
  }, { nowMs: NOW });
  assert.equal(result.selectedRoute, 'TAILSCALE_PRIVATE');
});

test('an explicitly uncertain or already-running direct attempt must be reconciled, not re-dispatched', () => {
  for (const directHandoffStatus of ['PENDING','UNKNOWN','FAILED','BLOCKED','TIMEOUT','RUNNING','COMPLETED']) {
    const result = projectChatHandoffContinuity({directHandoffStatus, localSovereignCommanderAvailable:true, sovereignRelay:relay(), scheduledMailboxAvailable:true, tailscalePrivateAvailable:true}, {nowMs:NOW});
    assert.equal(result.selectedRoute,'HOLD_ORIGINAL_HANDOFF_RECONCILIATION',directHandoffStatus);
    assert.equal(result.duplicateDispatchAllowed,false);
    assert.equal(result.operatorActionRequired,false);
  }
});

test('confirmed pre-admission transport unavailability still selects an independently available backup', () => {
  const result = projectChatHandoffContinuity({directHandoffStatus:'UNAVAILABLE', sovereignRelay:relay(), scheduledMailboxAvailable:true}, {nowMs:NOW});
  assert.equal(result.selectedRoute,'SOVEREIGN_RELAY_FAST_CARRIER');
  assert.equal(result.directHandoffFailedBeforeReceipt,true);
});


test('explicit malformed status never impersonates acceptance or triggers a new route', () => {
  for (const status of [['UNKNOWN'], ['UNAVAILABLE'], ['ACCEPTED'], { toString: () => 'UNAVAILABLE' }, 0, '', ' ', null, undefined]) {
    const result = projectChatHandoffContinuity({ directHandoffStatus: status, localSovereignCommanderAvailable: true, sovereignRelay: relay(), scheduledMailboxAvailable: true, tailscalePrivateAvailable: true }, { nowMs: NOW });
    assert.equal(result.directHandoffStatus, 'UNKNOWN');
    assert.equal(result.selectedRoute, 'HOLD_ORIGINAL_HANDOFF_RECONCILIATION');
    assert.equal(result.directHandoffFailedBeforeReceipt, false);
    assert.equal(result.duplicateDispatchAllowed, false);
  }
  const omitted = projectChatHandoffContinuity({ localSovereignCommanderAvailable: true }, { nowMs: NOW });
  assert.equal(omitted.selectedRoute, 'LOCAL_SOVEREIGN_COMMANDER_MCP');
});
