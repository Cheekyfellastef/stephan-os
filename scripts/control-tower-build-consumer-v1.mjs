import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { createHash } from 'node:crypto';
import { createMailboxExecutionLedger } from './canonical-mailbox-execution-ledger-v1.mjs';
import { readControlTowerBuildRequestV1, readHistoricalControlTowerBuildRequestV1,
  isAuthenticatedControlTowerBuildRequestV1 } from '../shared/agents/controlTowerBuildReaderV1.mjs';
import { callSovereignMaintenanceOwnerV1,
  consumeSovereignMaintenancePreDispatchRefusalV1 } from '../shared/agents/sovereignCommanderRemoteMailboxV1.mjs';
import { resolveGithubAuth } from '../stephanos-server/services/githubAuthResolver.js';
import { FIXED_MAINTENANCE_RUNTIME_ROUTE_V1 } from './sovereign-fixed-runtime-parent-v1.mjs';
import { CONTROL_TOWER_BUILD_OPERATION, CONTROL_TOWER_OBSERVE_OPERATION,
  CONTROL_TOWER_OPERATIONS_V1, parseControlTowerRequestIdV1,
  controlTowerRequestIdentityValidV1 } from '../shared/agents/controlTowerBuildRequestV1.mjs';
import { mailboxRotationDigest } from '../shared/agents/canonicalMailboxRotationV1.mjs';
import { projectDigestBoundControlTowerLatestObservationV1 } from '../shared/agents/controlTowerBuildBeaconFactsV1.mjs';
import { createControlTowerRequestObservationV1, projectControlTowerLatestRequestObservationV1,
  controlTowerObservationBlockerV1, controlTowerBuildObservationUnresolvedV1,
  controlTowerMissingLedgerObservationV1, projectControlTowerLedgerObservationV1 } from '../shared/agents/controlTowerRequestObservationV1.mjs';
import { inspectSovereignControlSystemV1 } from './sovereign-commander-native-inspect.mjs';
import { projectSovereignControlSystemStatusV1, SOVEREIGN_CONTROL_SYSTEM_INSPECTION_SCHEMA_V1 } from '../shared/agents/sovereignControlSystemStatusV1.mjs';

const SCHEMA = 'stephanos.control-tower-build-consumer.v1';
const POLL_STATES = new Set(['WAITING', 'HELD', 'REPLAY_HELD', 'UNKNOWN', 'WAKE_BLOCKED', 'WAKE_COMPLETED',
  'OBSERVATION_COMPLETED', 'OBSERVATION_BLOCKED']);
const ACTION = FIXED_MAINTENANCE_RUNTIME_ROUTE_V1.actionId;
// A protected-main BUILD wake can arrive before the local Sovereign Commander
// has adopted the same head. Only the process-memory-bound protocol refusal
// proves that no credential read or MCP POST happened, so only that refusal is
// safe to retry on the same durable reservation.
export const CONTROL_TOWER_PROTOCOL_RETRY_ATTEMPTS = 12;
export const CONTROL_TOWER_PROTOCOL_RETRY_INTERVAL_MS = 5_000;
const SHA = /^[a-f0-9]{40}$/;
const requestId = value => parseControlTowerRequestIdV1(value)?.requestId || '';
const requestPointers = value => Object.freeze({
  latestBuildRequestId: requestId(value?.latestBuildRequestId),
  latestObserveRequestId: requestId(value?.latestObserveRequestId),
});
const code = value => /^[A-Z0-9_:-]{1,160}$/.test(value || '') ? value : 'CONTROL_TOWER_BUILD_WAKE_UNPROVEN';
const result = (state, blocker = '', extra = {}) => Object.freeze({
  schemaVersion: SCHEMA, state, blocker, ...extra,
  buildStartedProven: false, nativePickupProven: false, goalCompletionProven: false,
  sourceMutationAllowed: false, mergeAuthority: false, leaseSeizureAllowed: false,
});

export function controlTowerBuildInitialStatusV1(pointers = {}) {
  return result('WAITING', 'CONTROL_TOWER_BUILD_NOT_OBSERVED', {
    observedAtUtc: '', requestPointers: requestPointers(pointers),
  });
}

// The single state transition for cached polls and relay failure paths. New
// polls may replace current evidence; only validated ledger observations or
// reservation-derived locators replace retained history. Failure is not erasure.
export function retainControlTowerBuildStatusV1(previous, observed, {
  nowMs = Date.now(), failureBlocker = 'CONTROL_TOWER_BUILD_OBSERVATION_FAILED',
} = {}) {
  const safePrevious = previous && typeof previous === 'object' && !Array.isArray(previous) ? previous : {};
  const valid = observed && typeof observed === 'object' && !Array.isArray(observed)
    && observed.schemaVersion === SCHEMA && POLL_STATES.has(observed.state)
    && ['buildStartedProven', 'nativePickupProven', 'goalCompletionProven', 'sourceMutationAllowed',
      'mergeAuthority', 'leaseSeizureAllowed'].every(flag => observed[flag] === false)
    && typeof observed.observedAtUtc === 'string' && Number.isFinite(Date.parse(observed.observedAtUtc))
    && Date.parse(observed.observedAtUtc) <= nowMs + 5000;
  const next = valid ? observed : {};
  const project = value => projectDigestBoundControlTowerLatestObservationV1(value, { nowMs });
  const build = value => {
    const item = project(value);
    return item && [CONTROL_TOWER_BUILD_OPERATION, ''].includes(item.operation) ? item : null;
  };
  const inspect = value => {
    const item = project(value);
    return item?.operation === CONTROL_TOWER_OBSERVE_OPERATION ? item : null;
  };
  const latestBuildRequestObservation = build(next.latestBuildRequestObservation) || build(safePrevious.latestBuildRequestObservation);
  const currentObserve = inspect(next.latestControlSystemObservation);
  const latestControlSystemObservation = currentObserve || inspect(safePrevious.latestControlSystemObservation);
  const observationPoll = valid && next.state.startsWith('OBSERVATION_');
  const pollValid = valid && (!observationPoll || (controlTowerRequestIdentityValidV1(next)
    && currentObserve?.requestId === next.requestId && currentObserve.runId === next.runId
    && currentObserve.sourceHead === next.sourceHead && currentObserve.state === next.state
    && currentObserve.blocker === next.blocker
    && next.operation === CONTROL_TOWER_OBSERVE_OPERATION && currentObserve.observationProofHash
    && currentObserve.observationProofHash === next.observationProofHash
    && (next.wakeProofHash === undefined || next.wakeProofHash === '')));
  const latestRequestObservation = [latestBuildRequestObservation, latestControlSystemObservation].filter(Boolean)
    .sort((a, b) => (Date.parse(b.acceptedAtUtc) || 0) - (Date.parse(a.acceptedAtUtc) || 0) || b.runId - a.runId)[0] || null;
  const oldPointers = requestPointers(safePrevious.requestPointers), newPointers = requestPointers(next.requestPointers);
  // A corrupted detail must not erase the bounded locator of the original
  // observation; the ledger always re-reads this ID before any inference.
  const nextObserveLocator = observationPoll && next.operation === CONTROL_TOWER_OBSERVE_OPERATION
    && controlTowerRequestIdentityValidV1(next) ? next.requestId : '';
  const pointers = requestPointers({
    latestBuildRequestId: newPointers.latestBuildRequestId || latestBuildRequestObservation?.requestId || oldPointers.latestBuildRequestId,
    latestObserveRequestId: newPointers.latestObserveRequestId || nextObserveLocator || latestControlSystemObservation?.requestId || oldPointers.latestObserveRequestId,
  });
  const extra = { observedAtUtc: valid ? next.observedAtUtc : new Date(nowMs).toISOString() };
  if (controlTowerRequestIdentityValidV1(next)) {
    extra.requestId = next.requestId; extra.runId = next.runId;
    if (next.ownerCommentId !== undefined) extra.ownerCommentId = next.ownerCommentId;
    if (typeof next.sourceHead === 'string' && SHA.test(next.sourceHead)) extra.sourceHead = next.sourceHead;
    if (CONTROL_TOWER_OPERATIONS_V1.includes(next.operation)) extra.operation = next.operation;
    if (Number.isSafeInteger(next.artifactId) && next.artifactId > 0) extra.artifactId = next.artifactId;
    for (const key of ['artifactSha256', 'wakeProofHash', 'observationProofHash'])
      if (!(observationPoll && !pollValid && ['observationProofHash', 'wakeProofHash'].includes(key))
        && typeof next[key] === 'string' && /^[a-f0-9]{64}$/.test(next[key])) extra[key] = next[key];
    if (next.proofRef === `https://github.com/Cheekyfellastef/stephan-os/actions/runs/${next.runId}`) extra.proofRef = next.proofRef;
  }
  const currentPoll = result(pollValid ? next.state : 'HELD', pollValid && next.blocker === '' ? ''
    : controlTowerObservationBlockerV1(observationPoll && !pollValid ? 'CONTROL_TOWER_OBSERVATION_PROOF_INVALID'
      : valid ? next.blocker : failureBlocker, 'CONTROL_TOWER_BUILD_OBSERVATION_FAILED'), extra);
  return Object.freeze({ ...currentPoll, currentPoll, latestBuildRequestObservation, latestControlSystemObservation,
    latestRequestObservation, controlSystemStatus: latestControlSystemObservation?.controlSystemStatus || null,
    requestPointers: pointers });
}

// An adapter of the existing relay, executor and execution ledger. These are
// transport wake receipts: they never enter the Mission Worker's source-proof
// history or substitute for source claims, pickup, tests or goal completion.
export async function consumeControlTowerBuildRequestV1({
  sourceHead, repoRoot, env = process.env, readSourceHead, now = () => new Date(),
  testOnly = false, dependencies, latestBuildRequestId = '', latestObserveRequestId = '',
} = {}) {
  if (dependencies && (!testOnly || !process.env.NODE_TEST_CONTEXT)) throw Error('test-only dependencies');
  const deps = { resolveAuth: resolveGithubAuth, readRequest: readControlTowerBuildRequestV1,
    readHistoricalRequest: readHistoricalControlTowerBuildRequestV1,
    isAuthenticated: isAuthenticatedControlTowerBuildRequestV1,
    createLedger: createMailboxExecutionLedger, execute: callSovereignMaintenanceOwnerV1,
    inspect: inspectSovereignControlSystemV1,
    sleep: delayMs => new Promise(resolveDelay => setTimeout(resolveDelay, delayMs)),
    ...dependencies };
  let request = null, reserved = false, ledger = null, initialObservation = null;
  let latestBuild = null, latestObserve = null, discovery = null;
  const restore = (id, operation) => {
    if (!requestId(id) || typeof ledger?.inspectControlTower !== 'function') return null;
    const value = ledger.inspectControlTower(id, { nowMs: now().getTime() });
    // A legacy build-era pointer carries no operation proof. It remains an
    // unresolved build observation, never an observation completion.
    if (value && (value.operation === operation || (operation === CONTROL_TOWER_BUILD_OPERATION && !value.operation))) return value;
    return null;
  };
  const refreshStoredRequest = () => {
    if (!request) return;
    const value = restore(request.requestId, request.operation);
    if (request.operation === CONTROL_TOWER_BUILD_OPERATION) latestBuild = value || latestBuild;
    if (request.operation === CONTROL_TOWER_OBSERVE_OPERATION) latestObserve = value || latestObserve;
  };
  const finish = (state, blocker = '', extra = {}) => {
    const at = now();
    return retainControlTowerBuildStatusV1(null, result(state, blocker, { ...extra, observedAtUtc: at.toISOString(),
      latestBuildRequestObservation: latestBuild, latestControlSystemObservation: latestObserve,
      requestPointers: requestPointers({ latestBuildRequestId: latestBuild?.requestId || latestBuildRequestId,
        latestObserveRequestId: latestObserve?.requestId || latestObserveRequestId }) }), { nowMs: at.getTime() });
  };
  const evidence = () => request ? { requestId: request.requestId, runId: request.runId, sourceHead: request.sourceHead,
    ...(request.ownerCommentId !== undefined ? { ownerCommentId: request.ownerCommentId } : {}),
    operation: request.operation, artifactId: request.artifactId, artifactSha256: request.artifactSha256, proofRef: request.proofRef } : {};
  try {
    if (!SHA.test(sourceHead || '') || typeof readSourceHead !== 'function'
      || await readSourceHead() !== sourceHead) return finish('HELD', 'CONTROL_TOWER_INSTALLED_SOURCE_UNPROVEN');
    // The original ledger's wx reservation and cross-carrier request identity
    // remain authoritative. No second queue, claim store or execution owner.
    const mailboxWorkspace = resolve(env.STEPHANOS_SHARED_WORKSPACE_ROOT
      || join(homedir(), 'Documents', 'Stephanos', 'shared-agent-workspace'));
    ledger = deps.createLedger(join(mailboxWorkspace, 'github-command-mailbox'));
    latestBuild = restore(latestBuildRequestId, CONTROL_TOWER_BUILD_OPERATION)
      || controlTowerMissingLedgerObservationV1(latestBuildRequestId);
    latestObserve = restore(latestObserveRequestId, CONTROL_TOWER_OBSERVE_OPERATION);
    const knownBuildUnresolved = controlTowerBuildObservationUnresolvedV1(
      latestBuild, { nowMs: now().getTime() });
    const auth = await deps.resolveAuth();
    const acquireRequest = observationOnly => deps.readRequest({ token: auth?.token,
      now: () => now().toISOString(), observationOnly,
      isRequestRecorded: id => ledger.has(id),
      isRecorded: runId => ledger.has('control-tower-build-' + runId + '-1') });
    const retainedBuildLocator = Boolean(requestId(latestBuildRequestId)
      && latestBuild?.requestId === latestBuildRequestId);
    let observed = retainedBuildLocator ? await acquireRequest(knownBuildUnresolved) : null;
    // A retained locator is read through the original ledger above. An
    // authenticated read-only request can inspect that exact history without
    // scanning every unrelated lifetime mailbox record first. This does not
    // assert that another reservation is absent or establish BUILD readiness.
    // A cold start without a retained BUILD locator still recovers its history.
    const retainedObservation = observed?.ok === true && deps.isAuthenticated(observed.request)
      && observed.request.operation === CONTROL_TOWER_OBSERVE_OPERATION
      && retainedBuildLocator;
    // A validated original BUILD reservation or missing retained record is
    // already enough to refuse new BUILD. A later admitted BUILD still requires
    // the original complete read-set scan; this never retires or replays custody.
    discovery = knownBuildUnresolved
      ? { ok: false, blocker: 'CONTROL_TOWER_PREVIOUS_BUILD_UNRESOLVED' }
      : retainedObservation ? null
      : typeof ledger.discoverControlTower === 'function'
        ? await ledger.discoverControlTower({ nowMs: now().getTime() }) : null;
    if (discovery?.ok) {
      if (latestBuild?.detailState !== 'MISSING') latestBuild = discovery.latestBuildRequestObservation || latestBuild;
      latestObserve = discovery.latestControlSystemObservation || latestObserve;
    }
    if (!retainedObservation && latestBuild?.ledgerPhase === 'RESERVED' && latestBuild.state === 'RESERVED') {
      const historical = await deps.readHistoricalRequest({
        token: auth?.token, runId: latestBuild.runId, now: () => now().toISOString(),
      });
      const historicalRequest = historical?.ok === true ? historical.request : null;
      const historicalDigest = historicalRequest
        ? mailboxRotationDigest({ ...historicalRequest, issueNumber: 2315 }) : '';
      // Metadata-bearing rows bind recovery to the exact original command
      // digest. Legacy rows deliberately lack that projected digest and retain
      // the older retirement function's own binding check instead.
      const legacyReservation = latestBuild.detailState === 'LEGACY_DETAIL_UNAVAILABLE'
        && typeof ledger.retireLegacyControlTowerReservation === 'function';
      const supersededObservedReservation = latestBuild.detailState === 'OBSERVED'
        && latestBuild.operation === CONTROL_TOWER_BUILD_OPERATION
        && SHA.test(latestBuild.sourceHead || '') && latestBuild.sourceHead !== sourceHead;
      const historicalBindingProven = historicalRequest
        && historicalRequest.requestId === latestBuild.requestId
        && historicalRequest.operation === CONTROL_TOWER_BUILD_OPERATION
        && (legacyReservation || (supersededObservedReservation
          && historicalDigest === latestBuild.commandDigest));
      const graceMs = FIXED_MAINTENANCE_RUNTIME_ROUTE_V1.executionTimeoutMs + 60_000;
      const expiredBeyondExecution = historicalBindingProven
        && Number.isFinite(Date.parse(historicalRequest.expiresAtUtc))
        && Date.parse(historicalRequest.expiresAtUtc) + graceMs <= now().getTime();
      if (expiredBeyondExecution && (legacyReservation || supersededObservedReservation)) {
        const report = await deps.inspect({
          expectedMain: sourceHead, controlTowerRequestId: latestBuild.requestId,
        });
        const status = projectSovereignControlSystemStatusV1(report);
        const quiescent = report?.schemaVersion === SOVEREIGN_CONTROL_SYSTEM_INSPECTION_SCHEMA_V1
          && report.observationCompleted === true && status?.observationCompleted === true
          && status.source?.sourceHead === sourceHead && status.source?.expectedMain === sourceHead
          && status.source?.stable === true
          && status.owner?.available === true && status.owner?.stable === true
          && status.guardian?.available === true && status.guardian.running === false
          && status.guardian.maintenanceInFlight === false
          && status.guardian.custodyState === 'NOT_HELD_REPORTED'
          && status.requestLedger?.requested === true && status.requestLedger.recordObserved === true
          && status.requestLedger.phase === 'RESERVED';
        if (quiescent) {
          if (legacyReservation) {
            ledger.retireLegacyControlTowerReservation({
              request: historicalRequest, nowMs: now().getTime(),
            });
          } else {
            // Preserve uncertainty as an explicit terminal carrier failure.
            // This does not claim that the old build ran or did not run. The
            // fresh request still re-enters the original goal/lease/custody
            // gates and cannot inherit execution authority from this repair.
            const terminal = createControlTowerRequestObservationV1(historicalRequest, {
              commandDigest: latestBuild.commandDigest,
              acceptedAtUtc: latestBuild.acceptedAtUtc,
              observedAtUtc: now().toISOString(),
              nowMs: now().getTime(),
              state: 'WAKE_BLOCKED',
              blocker: 'CONTROL_TOWER_BUILD_DELIVERY_UNPROVEN',
            });
            if (terminal) ledger.complete({
              requestId: historicalRequest.requestId, issueNumber: 2315, state: 'BLOCKED',
              controlTowerObservation: terminal,
            });
          }
          discovery = typeof ledger.discoverControlTower === 'function'
            ? await ledger.discoverControlTower({ nowMs: now().getTime() }) : null;
          if (discovery?.ok) {
            latestBuild = discovery.latestBuildRequestObservation || latestBuild;
            latestObserve = discovery.latestControlSystemObservation || latestObserve;
          }
        }
      }
    }
    const observationOnly = discovery?.ok !== true
      || controlTowerBuildObservationUnresolvedV1(latestBuild, { nowMs: now().getTime() });
    // Discovery may reveal an older reservation after acquisition, or the
    // original recovery may close a proved obsolete reservation. Reacquire
    // only when that changes which operation is permitted. An already selected
    // OBSERVE never acquires mutation authority from a skipped or failed scan.
    if (!observed || (!retainedObservation && observationOnly !== knownBuildUnresolved
      && (!observationOnly || (observed.ok && observed.request.operation !== CONTROL_TOWER_OBSERVE_OPERATION))))
      observed = await acquireRequest(observationOnly);
    if (!observed.ok) return discovery?.ok !== true
      ? finish('HELD', discovery?.blocker || 'CONTROL_TOWER_LEDGER_DISCOVERY_UNPROVEN')
      : controlTowerBuildObservationUnresolvedV1(latestBuild, { nowMs: now().getTime() })
        ? finish('HELD', 'CONTROL_TOWER_PREVIOUS_BUILD_UNRESOLVED') : finish('WAITING', code(observed.blocker));
    request = observed.request;
    if (!deps.isAuthenticated(request) || !CONTROL_TOWER_OPERATIONS_V1.includes(request.operation))
      return finish('HELD', 'CONTROL_TOWER_BUILD_REQUEST_NOT_AUTHENTICATED');
    if (request.sourceHead !== sourceHead || Date.parse(request.expiresAtUtc) <= now().getTime()
      || await readSourceHead() !== sourceHead) return finish('HELD', 'CONTROL_TOWER_BUILD_SOURCE_OR_EXPIRY_CHANGED', evidence());
    if (ledger.has(request.requestId)) { refreshStoredRequest(); return finish('REPLAY_HELD', 'CONTROL_TOWER_BUILD_REQUEST_ALREADY_RECORDED', evidence()); }
    // An independent MISSING locator is an unresolved history gap even when
    // a full scan is empty. Never erase it before a mutating admission call.
    if (request.operation === CONTROL_TOWER_BUILD_OPERATION
      && controlTowerBuildObservationUnresolvedV1(latestBuild, { nowMs: now().getTime() }))
      return finish('HELD', 'CONTROL_TOWER_PREVIOUS_BUILD_UNRESOLVED', evidence());
    const command = { ...request, issueNumber: 2315 };
    let reservation;
    if (request.operation === CONTROL_TOWER_BUILD_OPERATION) {
      if (typeof ledger.discoverAndReserveControlTower !== 'function')
        return finish('HELD', 'CONTROL_TOWER_LEDGER_DISCOVERY_UNPROVEN', evidence());
      discovery = await ledger.discoverAndReserveControlTower(command, {
        nowMs: now().getTime(), now: () => now().getTime(), readSourceHead,
      });
      if (discovery?.reservationAttempted === true) {
        reserved = true;
        latestBuildRequestId = request.requestId;
      }
      if (discovery?.ok !== true) {
        if (reserved) refreshStoredRequest();
        return finish(reserved ? 'UNKNOWN' : 'HELD',
          discovery?.blocker || 'CONTROL_TOWER_LEDGER_DISCOVERY_UNPROVEN', evidence());
      }
      if (latestBuild?.detailState !== 'MISSING') latestBuild = discovery.latestBuildRequestObservation || latestBuild;
      latestObserve = discovery.latestControlSystemObservation || latestObserve;
      reservation = discovery.reservation;
      if (!reservation) return finish('HELD',
        discovery.blocker || 'CONTROL_TOWER_LEDGER_DISCOVERY_UNPROVEN', evidence());
      initialObservation = reservation.controlTowerObservation;
    } else {
      initialObservation = createControlTowerRequestObservationV1(request, {
        commandDigest: mailboxRotationDigest(command), acceptedAtUtc: now().toISOString(), nowMs: now().getTime(),
      });
      if (!initialObservation) return finish('HELD', 'CONTROL_TOWER_BUILD_REQUEST_OBSERVATION_INVALID', evidence());
      reservation = ledger.reserve(command, { controlTowerObservation: initialObservation });
    }
    reserved = true;
    // Only the original ledger establishes acceptance. Current status is a
    // locator/projection, never a second execution or dedupe authority.
    const previousBuildRequestId = latestBuild?.requestId || '';
    // The successful original wx reservation establishes this locator before
    // any diagnostic re-read can fail. Its returned record is a real ledger fact.
    if (request.operation === CONTROL_TOWER_BUILD_OPERATION) latestBuildRequestId = request.requestId;
    if (request.operation === CONTROL_TOWER_OBSERVE_OPERATION) latestObserveRequestId = request.requestId;
    const reservedObservation = projectControlTowerLedgerObservationV1(reservation, { nowMs: now().getTime() });
    if (request.operation === CONTROL_TOWER_BUILD_OPERATION) latestBuild = reservedObservation || latestBuild;
    if (request.operation === CONTROL_TOWER_OBSERVE_OPERATION) latestObserve = reservedObservation || latestObserve;
    refreshStoredRequest();
    // A durable reservation precedes the sole invocation. Crash, corruption,
    // lost response or incomplete terminal publication retain the reservation.
    if (await readSourceHead() !== sourceHead || Date.parse(request.expiresAtUtc) <= now().getTime())
      return finish('HELD', 'CONTROL_TOWER_BUILD_SOURCE_OR_EXPIRY_CHANGED', evidence());
    if (request.operation === CONTROL_TOWER_OBSERVE_OPERATION) {
      // This fixed read-only route never calls the maintenance owner or MCP.
      // Inspect the preceding build's ledger identity, not our own new claim.
      const report = await deps.inspect({ expectedMain: sourceHead,
        ...(previousBuildRequestId ? { controlTowerRequestId: previousBuildRequestId } : {}) });
      const controlSystemStatus = projectSovereignControlSystemStatusV1(report);
      const completed = report?.schemaVersion === SOVEREIGN_CONTROL_SYSTEM_INSPECTION_SCHEMA_V1
        && report.observationCompleted === true && controlSystemStatus?.observationCompleted === true
        && controlSystemStatus.source?.sourceHead === sourceHead
        && controlSystemStatus.source?.expectedMain === sourceHead;
      const state = completed ? 'OBSERVATION_COMPLETED' : 'OBSERVATION_BLOCKED';
      const blocker = completed ? '' : 'CONTROL_TOWER_OBSERVATION_BLOCKED';
      const terminal = createControlTowerRequestObservationV1(request, {
        commandDigest: initialObservation.commandDigest, acceptedAtUtc: initialObservation.acceptedAtUtc,
        observedAtUtc: now().toISOString(), nowMs: now().getTime(), state, blocker, controlSystemStatus,
        observationProofHash: createHash('sha256').update(JSON.stringify(controlSystemStatus)).digest('hex'),
      });
      if (!terminal) return finish('UNKNOWN', 'CONTROL_TOWER_OBSERVATION_UNPROVEN', evidence());
      ledger.complete({ requestId: request.requestId, issueNumber: 2315, state: completed ? 'DONE' : 'BLOCKED',
        controlTowerObservation: terminal });
      refreshStoredRequest();
      return finish(state, blocker, { ...evidence(), observationProofHash: terminal.observationProofHash });
    }
    // Reuse the original compiled goal-builder profile and its complete bounded
    // deadline. A legacy heartbeat is not an admitted native Windows operation.
    // Request authentication grants intent only; the original owner retains
    // every identity/qualification/lease/goal/resource/custody gate.
    const ownerRequest = Object.freeze({ actionId: ACTION, arguments: Object.freeze({ actionId: ACTION }),
      timeoutMs: FIXED_MAINTENANCE_RUNTIME_ROUTE_V1.executionTimeoutMs });
    let owned = await deps.execute(ownerRequest);
    // Only a one-use fact retained by this actual delegation can establish
    // that the health rejection happened before credentials or an MCP POST.
    // That narrow fact permits a bounded same-process retry while protected
    // main and the authenticated request remain unchanged. Any other failure
    // still retains the existing custody/terminal semantics.
    let blockedBeforeDispatch = consumeSovereignMaintenancePreDispatchRefusalV1(owned, ownerRequest);
    let preDispatchEnvironmentChanged = false;
    for (let attempt = 0;
      blockedBeforeDispatch
      && owned?.blocker === 'SOVEREIGN_MAINTENANCE_OWNER_PROTOCOL_REQUIRED'
      && attempt < CONTROL_TOWER_PROTOCOL_RETRY_ATTEMPTS;
      attempt += 1) {
      const expiresAtMs = Date.parse(request.expiresAtUtc);
      if (await readSourceHead() !== sourceHead
        || !Number.isFinite(expiresAtMs)
        || expiresAtMs <= now().getTime() + CONTROL_TOWER_PROTOCOL_RETRY_INTERVAL_MS) {
        preDispatchEnvironmentChanged = true;
        break;
      }
      await deps.sleep(CONTROL_TOWER_PROTOCOL_RETRY_INTERVAL_MS);
      if (await readSourceHead() !== sourceHead || expiresAtMs <= now().getTime()) {
        preDispatchEnvironmentChanged = true;
        break;
      }
      owned = await deps.execute(ownerRequest);
      blockedBeforeDispatch = consumeSovereignMaintenancePreDispatchRefusalV1(owned, ownerRequest);
    }
    const exactOwnerAction = owned?.command?.plan?.processId === ACTION;
    const completed = exactOwnerAction && owned?.ok === true
      && owned.finalVerdict === 'SOVEREIGN_COMMANDER_COMMAND_COMPLETED' && /^[a-f0-9]{64}$/.test(owned.proofHash || '');
    const refused = exactOwnerAction && owned?.ok === false
      && owned.finalVerdict === 'SOVEREIGN_COMMANDER_EXECUTION_BLOCKED'
      && typeof owned.blocker === 'string' && code(owned.blocker) === owned.blocker;
    // A transport failure may arrive after owner pickup. Without a matching
    // completed/refused owner response, retain custody and never terminalize.
    if (!completed && !refused && !blockedBeforeDispatch) return finish('UNKNOWN', code(owned?.blocker), evidence());
    const blocker = completed ? '' : preDispatchEnvironmentChanged
      ? 'CONTROL_TOWER_BUILD_SOURCE_OR_EXPIRY_CHANGED'
      : controlTowerObservationBlockerV1(owned?.blocker);
    const terminal = createControlTowerRequestObservationV1(request, {
      commandDigest: initialObservation.commandDigest, acceptedAtUtc: initialObservation.acceptedAtUtc,
      observedAtUtc: now().toISOString(), nowMs: now().getTime(), state: completed ? 'WAKE_COMPLETED' : 'WAKE_BLOCKED',
      blocker, wakeProofHash: completed ? owned.proofHash : '',
    });
    if (!terminal) return finish('UNKNOWN', 'CONTROL_TOWER_BUILD_DELIVERY_UNPROVEN', evidence());
    ledger.complete({ requestId: request.requestId, issueNumber: 2315, state: completed ? 'DONE' : 'BLOCKED',
      ...(completed ? { proofHash: owned.proofHash } : {}), controlTowerObservation: terminal });
    refreshStoredRequest();
    return finish(completed ? 'WAKE_COMPLETED' : 'WAKE_BLOCKED', blocker,
      { ...evidence(), wakeProofHash: completed ? owned.proofHash : '' });
  } catch {
    // Do not rewrite RESERVED to annotate UNKNOWN: a lost response retains the
    // same durable identity, and no new metadata writer can race completion.
    return finish(reserved ? 'UNKNOWN' : 'HELD', 'CONTROL_TOWER_BUILD_DELIVERY_UNPROVEN', evidence());
  }
}

// Cooldown is part of the existing relay cycle, not another scheduled lane.
export function createControlTowerBuildConsumerV1(options) {
  let next = 0, cached = controlTowerBuildInitialStatusV1(options), pending = null;
  let latestBuildRequestId = options.latestBuildRequestId || '';
  let latestObserveRequestId = options.latestObserveRequestId || '';
  return async () => {
    const clock = (options.now || (() => new Date()))().getTime();
    if (pending) return pending;
    if (clock >= next - 30000 && clock < next) return cached;
    pending = (async () => {
      const observed = await consumeControlTowerBuildRequestV1({ ...options, latestBuildRequestId, latestObserveRequestId });
      cached = retainControlTowerBuildStatusV1(cached, observed, { nowMs: (options.now || (() => new Date()))().getTime() });
      if (cached.requestPointers.latestBuildRequestId) latestBuildRequestId = cached.requestPointers.latestBuildRequestId;
      if (cached.requestPointers.latestObserveRequestId) latestObserveRequestId = cached.requestPointers.latestObserveRequestId;
      next = (options.now || (() => new Date()))().getTime() + 30000; return cached;
    })();
    try { return await pending; }
    finally { pending = null; }
  };
}

// A status record restores only bounded locators. Its observations cannot mint
// a ledger outcome or request; each ID is re-read through the original ledger.
export function controlTowerRequestPointersFromRelayStatusV1(status) {
  if (!status || status.schema !== 'stephanos.sovereign-relay-daemon.v1'
    || status.statusId !== 'sovereign-relay-current') return Object.freeze({});
  const value = status.controlTowerBuild;
  const nowMs = Date.now();
  const pointers = requestPointers(value?.requestPointers);
  const build = projectControlTowerLatestRequestObservationV1(value?.latestBuildRequestObservation,
    { expectedHead: status.sourceHead, nowMs });
  const observe = projectControlTowerLatestRequestObservationV1(value?.latestControlSystemObservation,
    { expectedHead: status.sourceHead, nowMs });
  const legacy = value?.operation !== CONTROL_TOWER_OBSERVE_OPERATION
    && !String(value?.state || '').startsWith('OBSERVATION_') && requestId(value?.requestId) ? value.requestId : '';
  return Object.freeze({
    latestBuildRequestId: pointers.latestBuildRequestId || build?.requestId || legacy,
    latestObserveRequestId: pointers.latestObserveRequestId || observe?.requestId || '',
  });
}
