/**
 * Retired candidate-only custody facade.
 *
 * Historical journal phases, a PID-absence callback, an existing marker file,
 * and a locally written receipt cannot establish exclusive native ownership.
 * Genuine vendor custody/maintenance lives in the incumbent's reviewed native
 * route. This source helper neither substitutes for that route nor invokes it.
 *
 * The two former entry points remain fail-closed so an old caller cannot turn
 * historical evidence or a fabricated HANDOFF_SUCCESS object into activation.
 * No native process, credential, lock, journal, or request is read or changed.
 */
export const OWNERSHIP_HANDOFF_SCHEMA_VERSION = 'stephanos.openclaw-ownership-handoff.v1';
export const HANDOFF_STATUS = Object.freeze({
  BLOCKED_NATIVE_CUSTODY_UNBOUND: 'BLOCKED_NATIVE_CUSTODY_UNBOUND',
});
export async function validateOwnershipHandoff() {
  return Object.freeze({
    schemaVersion: OWNERSHIP_HANDOFF_SCHEMA_VERSION,
    status: HANDOFF_STATUS.BLOCKED_NATIVE_CUSTODY_UNBOUND,
    reason: 'GENUINE_INCUMBENT_NATIVE_CUSTODY_ROUTE_REQUIRED',
    custodyTransferred: false,
    nativeOperationInvoked: false,
    releaseAuthority: false,
  });
}
export async function createContinuityActivation() {
  throw new Error('GENUINE_INCUMBENT_NATIVE_CUSTODY_ROUTE_REQUIRED');
}

