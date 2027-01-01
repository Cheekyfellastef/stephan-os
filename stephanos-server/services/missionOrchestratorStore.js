import { createHash, randomUUID } from 'node:crypto';
import { fstatSync, lstatSync } from 'node:fs';
import { KNOWN_MALFORMED_PATCH_REPAIR_V1, knownMalformedPatchEvidenceMatchesV1 } from '../../shared/agents/knownMalformedPatchRetryV1.mjs';
import {
  appendFile,
  link,
  lstat,
  mkdir,
  open,
  opendir,
  readFile,
  readdir,
  rename,
  rm,
  unlink,
  writeFile,
} from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import {
  applyMissionOrchestratorEvent,
  buildMissionOperationsSnapshot,
  createMissionOrchestratorState,
} from '../../shared/agents/missionOrchestrator.mjs';

const MISSION_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{2,127}$/;
const EVENT_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{7,127}$/;
const LOCK_ATTEMPTS = 40;
const LOCK_DELAY_MS = 50;
const MAX_LEGACY_MISSION_ROOT_ENTRIES = 4096;
export const MISSION_STATE_LOCK_BUSY = 'MISSION_STATE_LOCK_BUSY';

function text(value, fallback = '') {
  if (value === null || value === undefined) return fallback;
  const normalized = String(value).trim();
  return normalized || fallback;
}

function safeMissionId(value) {
  const missionId = text(value).toLowerCase();
  if (!MISSION_ID_PATTERN.test(missionId)) throw new Error('Mission id is missing or invalid.');
  return missionId;
}

function safeEventId(value) {
  const eventId = text(value).toLowerCase();
  if (!EVENT_ID_PATTERN.test(eventId)) throw new Error('Event id is missing or invalid.');
  return eventId;
}

function sha256(value) {
  return createHash('sha256').update(String(value || ''), 'utf8').digest('hex');
}

function delay(milliseconds) {
  return new Promise((resolveDelay) => setTimeout(resolveDelay, milliseconds));
}

export function resolveMissionOrchestratorRoot(env = process.env) {
  const configured = text(env.STEPHANOS_MISSION_ORCHESTRATOR_DIR);
  if (configured) return resolve(configured);
  const userProfile = text(env.USERPROFILE);
  return userProfile
    ? resolve(userProfile, 'Documents', 'OpenClaw-Standalone', 'mission-runner', 'orchestrator')
    : '';
}

export function resolveMissionOperationsSnapshotRoot(env = process.env) {
  const configured = text(env.STEPHANOS_MISSION_OPERATIONS_DIR);
  if (configured) return resolve(configured);
  const userProfile = text(env.USERPROFILE);
  return userProfile
    ? resolve(userProfile, 'Documents', 'OpenClaw-Standalone', 'mission-runner', 'proof', 'mission-operations')
    : '';
}

// Closed identity for a failed worker result. Stored atomically with the
// resulting failed state; old unbound failures do not gain replay authority.
export function failedMissionWorkerResultIdentityV1(event = {}) {
  const missionId = text(event.missionId).toLowerCase();
  const eventId = text(event.eventId).toLowerCase();
  const actionId = text(event.actionId).toLowerCase();
  const adapter = text(event.adapter).toLowerCase();
  const resultId = text(event.resultId);
  if (text(event.eventType).toUpperCase() !== 'AGENT_RESULT_RECEIVED' || event.success !== false
      || !MISSION_ID_PATTERN.test(missionId) || !EVENT_ID_PATTERN.test(eventId)
      || !/^[a-z0-9][a-z0-9._:-]{2,160}$/.test(actionId) || !adapter || !resultId)
    return '';
  return sha256(JSON.stringify({ schemaVersion: 'stephanos.failed-worker-result-identity.v1',
    missionId, eventId, actionId, adapter, resultId, success: false,
    changedFiles: Array.isArray(event.changedFiles) ? event.changedFiles : [],
    receipt: event.receipt ?? null, error: text(event.error),
    sourceArtifactEscrow: event.sourceArtifactEscrow ?? null,
    offlinePublicationOutbox: event.offlinePublicationOutbox ?? null,
  }));
}

function missionPaths(root, missionId) {
  const safeId = safeMissionId(missionId);
  const resolvedRoot = resolve(root);
  return {
    root: resolvedRoot,
    statePath: resolve(resolvedRoot, `${safeId}.state.json`),
    eventPath: resolve(resolvedRoot, `${safeId}.events.ndjson`),
    // Equivalent original/elastic identities share the original owner's lock
    // for creation, transitions, queue publication and every pickup kind.
    lockPath: resolve(resolvedRoot, `${legacyMissionOwner(safeId) || safeId}.lock`),
    safeId,
  };
}

export async function writeMissionJsonAtomically(path, value, options = {}) {
  const renameFn = options.renameFn || rename;
  const openFn = options.openFn || open;
  const rmFn = options.rmFn || rm;
  const writeFileFn = options.writeFileFn || writeFile;
  const platform = options.platform || process.platform;
  const pid = Number.isInteger(options.pid) ? options.pid : process.pid;
  const nowMs = typeof options.nowMs === 'function' ? options.nowMs : Date.now;
  const payload = `${JSON.stringify(value, null, 2)}\n`;
  const temporaryPath = `${path}.tmp-${pid}-${nowMs()}`;

  await writeFileFn(temporaryPath, payload, { encoding: 'utf8', flag: 'wx', ...(options.durable ? { flush: true } : {}) });
  try {
    await renameFn(temporaryPath, path);
    return Object.freeze({ fallbackUsed: false, temporaryPath });
  } catch (error) {
    if (options.durable || platform !== 'win32' || error?.code !== 'EPERM') {
      await rmFn(temporaryPath, { force: true }).catch(() => {});
      throw error;
    }

    let handle;
    try {
      try {
        handle = await openFn(path, 'r+');
      } catch (openError) {
        if (openError?.code !== 'ENOENT') throw openError;
        handle = await openFn(path, 'w+');
      }
      await handle.writeFile(payload, 'utf8');
      await handle.truncate(Buffer.byteLength(payload));
      await handle.sync();
    } catch (fallbackError) {
      await rmFn(temporaryPath, { force: true }).catch(() => {});
      throw fallbackError;
    } finally {
      await handle?.close().catch(() => {});
    }
    await rmFn(temporaryPath, { force: true });
    return Object.freeze({ fallbackUsed: true, temporaryPath });
  }
}

async function atomicWriteJson(path, value, { durable = false } = {}) {
  await writeMissionJsonAtomically(path, value, {
    durable: durable || Boolean(value.storeMetadata?.supervisedRecoveryMaintenance),
  });
}

// Same mission lock/state, not a new lease or controller. The trusted service
// authenticates an exact maintenance decision while this lock is held.
export async function recordSupervisedOriginalSourceMaintenance(authorize, options = {}) {
  if (typeof authorize !== 'function') throw new Error('SUPERVISED_R7_AUTHENTICATOR_REQUIRED');
  const missionId = 'critical-2962-elastic-goal';
  const root = options.root || resolveMissionOrchestratorRoot(options.env || process.env);
  if (!root) throw new Error('SUPERVISED_R7_STORE_UNAVAILABLE');
  const paths = missionPaths(root, missionId);
  const guarded = await runWithMissionStatePrecondition(missionId,
    { expectedRevision: 7, expectedCurrentPhase: 'REPAIR_REQUIRED' }, async current => {
      const maintenance = await authorize(structuredClone(current));
      if (maintenance?.schemaVersion !== 'stephanos.supervised-r7-maintenance.v1'
          || maintenance.target?.missionId !== missionId || maintenance.target.revision !== 7
          || !/^[a-f0-9]{64}$/.test(maintenance.approvalEvidenceDigest || '')) {
        throw new Error('SUPERVISED_R7_MAINTENANCE_RECORD_INVALID');
      }
      const prior = current.storeMetadata?.supervisedRecoveryMaintenance;
      if (prior) {
        if (JSON.stringify(prior) === JSON.stringify(maintenance)) return current;
        if (prior.commandId === maintenance.commandId || prior.requestId === maintenance.requestId)
          throw new Error('SUPERVISED_R7_MAINTENANCE_ALREADY_RESERVED');
      }
      const history = current.storeMetadata?.supervisedRecoveryMaintenanceHistory || [];
      if (history.length >= 20) throw new Error('SUPERVISED_R7_MAINTENANCE_HISTORY_LIMIT');
      const next = withStoreMetadata(current, { supervisedRecoveryMaintenance: maintenance,
        ...(prior ? { supervisedRecoveryMaintenanceHistory: [...history, prior] } : {}) });
      await atomicWriteJson(paths.statePath, next);
      return next;
    }, { ...options, root });
  if (guarded.preconditionFailed) throw new Error('SUPERVISED_R7_MISSION_CHANGED');
  return guarded.result;
}

function sameMissionLockIdentity(handleInfo, pathInfo) {
  return handleInfo.isFile() && pathInfo.isFile() && !pathInfo.isSymbolicLink()
    && handleInfo.ino > 0n && handleInfo.dev === pathInfo.dev && handleInfo.ino === pathInfo.ino;
}

function sameOwnedMissionLock(handleInfo, pathInfo) {
  return sameMissionLockIdentity(handleInfo, pathInfo) && handleInfo.nlink === 1n && pathInfo.nlink === 1n;
}

function observeOwnedMissionLockSynchronously(lockHandle, lockPath) {
  try {
    const fd=lockHandle.fd;
    // Node FileHandle.fd is the live numeric descriptor; closed handles have
    // no usable descriptor. Never open a replacement path to regain custody.
    if (!Number.isInteger(fd) || fd < 0) return false;
    return sameOwnedMissionLock(fstatSync(fd,{bigint:true}),lstatSync(lockPath,{bigint:true}));
  } catch { return false; }
}

async function removeOwnedMissionLockAlias(handle, stagedPath, expectedLinks) {
  const handleInfo = await handle.stat({ bigint: true });
  const pathInfo = await lstat(stagedPath, { bigint: true });
  if (!sameMissionLockIdentity(handleInfo, pathInfo) || handleInfo.nlink !== expectedLinks
      || pathInfo.nlink !== expectedLinks) throw new Error('Mission lock staging identity is unproven.');
  await unlink(stagedPath);
}

function missionLockError(code, lockPath, cause) {
  return Object.assign(new Error(code, { cause }), { code, missionId: basename(lockPath, '.lock') });
}

async function acquireLock(lockPath) {
  // Prepare metadata on the same filesystem before publishing the canonical
  // name. An initialization error cannot leave a half-created mission lock.
  const stagedPath = lockPath + '.prepare-' + randomUUID();
  const handle = await open(stagedPath, 'wx', 0o600);
  let published = false;
  let ownershipExposed = false;
  try {
    await handle.writeFile(JSON.stringify({ pid: process.pid, acquiredAt: new Date().toISOString() }) + '\n', 'utf8');
    for (let attempt = 0; attempt < LOCK_ATTEMPTS; attempt += 1) {
      try {
        // Create only: never replace a peer's active name.
        await link(stagedPath, lockPath);
        published = true;
        break;
      } catch (error) {
        if (['ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EXDEV', 'EPERM'].includes(error?.code)) {
          throw missionLockError('MISSION_STATE_LOCK_ATOMIC_CREATE_UNAVAILABLE', lockPath, error);
        }
        if (error?.code !== 'EEXIST') throw error;
        if (attempt === LOCK_ATTEMPTS - 1) throw Object.assign(new Error('Mission state lock is busy.'), {
          code: MISSION_STATE_LOCK_BUSY,
          missionId: basename(lockPath, '.lock'),
        });
        await delay(LOCK_DELAY_MS);
      }
    }
    if (!published) throw missionLockError('MISSION_STATE_LOCK_ATOMIC_CREATE_UNAVAILABLE', lockPath);
    // Remove the staging alias first: all admitted users retain the same
    // one-link lock shape and an open handle until normal release.
    try {
      await removeOwnedMissionLockAlias(handle, stagedPath, 2n);
      if (!sameOwnedMissionLock(await handle.stat({ bigint: true }), await lstat(lockPath, { bigint: true }))) {
        throw missionLockError('MISSION_STATE_LOCK_OWNERSHIP_UNPROVEN', lockPath);
      }
    } catch (error) {
      // The canonical file may already be committed. Never guess at cleanup.
      throw missionLockError('MISSION_STATE_LOCK_PUBLISHED_NOT_ADMITTED', lockPath, error);
    }
    ownershipExposed = true;
    return handle;
  } finally {
    if (!ownershipExposed) {
      try {
        // Delete only our private staging name, never the canonical name.
        // An ambiguous link count or identity leaves the names as evidence.
        if (!published) await removeOwnedMissionLockAlias(handle, stagedPath, 1n).catch(() => {});
      } finally { await handle.close(); }
    }
  }
}

async function releaseLock(handle, lockPath) {
  // This is a cooperative exclusive lock. Do not remove a different file,
  // ambiguous path or replacement observed between acquisition and release.
  try {
    if (!sameOwnedMissionLock(await handle.stat({ bigint: true }), await lstat(lockPath, { bigint: true }))) {
      throw missionLockError('MISSION_STATE_LOCK_OWNERSHIP_UNPROVEN', lockPath);
    }
    await unlink(lockPath);
  } finally {
    await handle.close();
  }
}

function sanitizeEventForLog(event) {
  const sanitized = structuredClone(event);
  if (Object.hasOwn(sanitized, 'approvalToken')) sanitized.approvalToken = '[REDACTED]';
  return sanitized;
}


const PENDING_QUARANTINE_AUDIT_SCHEMA = 'stephanos.pending-quarantine-audit.v1';
const MAX_QUARANTINE_AUDIT_BYTES = 128 * 1024;
const MAX_MISSION_AUDIT_BYTES = 2 * 1024 * 1024;

// The quarantine state replacement and its NDJSON event are separate files.
// Record the exact sanitised audit event inside the atomic state first. A
// process crash after state replacement can then replay only these bytes under
// the existing mission lock, never infer or synthesize a second cancellation.
async function reconcilePendingQuarantineAudit(state, paths, options = {}) {
  const pending = state?.storeMetadata?.pendingQuarantineAuditEvent;
  if (pending === undefined) return state;
  const event = pending?.event;
  const serial = JSON.stringify(event);
  const fail = (reason) => { throw new Error(reason); };
  if (pending?.schemaVersion !== PENDING_QUARANTINE_AUDIT_SCHEMA
      || !serial || Buffer.byteLength(serial) > MAX_QUARANTINE_AUDIT_BYTES
      || pending.eventId !== state.storeMetadata?.lastEventId
      || !state.storeMetadata?.processedEventIds?.includes(pending.eventId)
      || event?.eventId !== pending.eventId || event?.missionId !== state.missionId
      || event?.eventType !== 'MISSION_CANCELLED'
      || event?.originalSourceQuarantineRequested !== true
      || !state.storeMetadata?.originalSourceAttemptFence
      || sha256(JSON.stringify(event.originalSourceAttemptFence))
        !== sha256(JSON.stringify(state.storeMetadata.originalSourceAttemptFence))
      || pending.eventSha256 !== sha256(serial)) {
    fail('ORIGINAL_QUARANTINE_AUDIT_JOURNAL_INVALID');
  }
  const log = await readFile(paths.eventPath, 'utf8');
  if (Buffer.byteLength(log) > MAX_MISSION_AUDIT_BYTES) {
    fail('ORIGINAL_QUARANTINE_AUDIT_LOG_UNBOUNDED');
  }
  const validLength = log.lastIndexOf('\n') + 1;
  const suffix = log.slice(validLength);
  const lines = log.slice(0, validLength).split('\n').filter(Boolean);
  if (lines.length > 2048) fail('ORIGINAL_QUARANTINE_AUDIT_LOG_UNBOUNDED');
  let matching = 0;
  for (const line of lines) {
    let parsed;
    try { parsed = JSON.parse(line); } catch { fail('ORIGINAL_QUARANTINE_AUDIT_LOG_CORRUPT'); }
    if (parsed?.eventId === pending.eventId) {
      if (line !== serial) fail('ORIGINAL_QUARANTINE_AUDIT_EVENT_CONFLICT');
      matching += 1;
    }
  }
  if (matching > 1 || (matching === 1 && suffix)) {
    fail('ORIGINAL_QUARANTINE_AUDIT_EVENT_DUPLICATE');
  }
  if (matching === 0) {
    if (suffix) {
      // A torn write is recoverable only if every trailing byte is an exact
      // prefix of this one persisted, hash-bound canonical event.
      if (!serial.startsWith(suffix)) fail('ORIGINAL_QUARANTINE_AUDIT_LOG_CORRUPT');
      const handle = await open(paths.eventPath, 'r+');
      try {
        await handle.truncate(Buffer.byteLength(log.slice(0, validLength)));
        await handle.sync();
      } finally { await handle.close(); }
    }
    const appendAudit = options.appendMissionAuditFile || appendFile;
    await appendAudit(paths.eventPath, serial + '\n',
      state.storeMetadata?.supervisedRecoveryMaintenance ? { encoding: 'utf8', flush: true } : 'utf8');
  }
  const clean = structuredClone(state);
  delete clean.storeMetadata.pendingQuarantineAuditEvent;
  await atomicWriteJson(paths.statePath, clean);
  return clean;
}

function withStoreMetadata(state, additions = {}) {
  return {
    ...state,
    storeMetadata: {
      processedEventIds: [],
      ...state.storeMetadata,
      ...additions,
    },
  };
}

function missionStatePreconditionFailed(state, precondition = {}) {
  const expectedRevision = Number(precondition.expectedRevision);
  const expectedCurrentPhase = text(precondition.expectedCurrentPhase).toUpperCase();
  return (
    (Number.isSafeInteger(expectedRevision) && state.revision !== expectedRevision)
    || (expectedCurrentPhase && state.currentPhase !== expectedCurrentPhase)
  );
}

function snapshotPathFor(missionId, snapshotRoot) {
  return resolve(snapshotRoot, safeMissionId(missionId) + '.orchestrator.snapshot.json');
}

// A completion marker records a past write, not the ongoing presence of the
// derived file. Discovery may request repair, but only locked replay can write.
export async function missionSnapshotMatches(state, snapshotRoot) {
  if (!snapshotRoot) throw new Error('MISSION_SNAPSHOT_ROOT_REQUIRED');
  const path = snapshotPathFor(state.missionId, snapshotRoot);
  let observed;
  try {
    observed = JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT' || error instanceof SyntaxError) return false;
    throw error;
  }
  return isDeepStrictEqual(observed, buildMissionOperationsSnapshot(state));
}

async function publishSnapshot(state, snapshotRoot, { durable = false } = {}) {
  if (!snapshotRoot) return { published: false, path: '' };
  const root = resolve(snapshotRoot);
  await mkdir(root, { recursive: true });
  const path = snapshotPathFor(state.missionId, root);
  // The projection omits store metadata. A parking receipt must never outlive
  // the snapshot it acknowledges, including on a retry of the same attempt.
  await atomicWriteJson(path, buildMissionOperationsSnapshot(state), {
    durable: durable || Boolean(state.storeMetadata?.manualWorktreeParkingV1),
  });
  return { published: true, path };
}


// Use the existing legacy mission lock for both producers. A partially
// persisted creation remains occupied even when only one file survives.
export function legacyMissionOwner(id) {
  if (id === 'critical-2002-goal-building-self-hosting' || /^critical-2002-elastic-goal(?:$|[-_.])/.test(id))
    return 'critical-2002-goal-building-self-hosting';
  if (id === 'critical-1418-universal-chat-bootstrap' || /^critical-1418-elastic-goal(?:$|[-_.])/.test(id))
    return 'critical-1418-universal-chat-bootstrap';
  return '';
}

async function assertNoOtherIdentity(paths) {
  const missionId = paths.safeId;
  const owner = legacyMissionOwner(missionId);
  if (!owner) return;
  // Count every entry to prove the family inventory completed. Async directory
  // iteration closes on success, refusal or read failure; never follow entries
  // or infer release from their contents, type or apparent terminal state.
  const directory = await opendir(paths.root);
  let inspected = 0;
  for await (const entry of directory) {
    if (++inspected > MAX_LEGACY_MISSION_ROOT_ENTRIES)
      throw new Error('LEGACY_MISSION_ALIAS_OCCUPIED');
    const name = entry.name.toLowerCase();
    const id = name.replace(/\.(state\.json|events\.ndjson)$/, '');
    if (id !== name && id !== missionId && legacyMissionOwner(id) === owner)
      throw new Error('LEGACY_MISSION_ALIAS_OCCUPIED');
  }
}

export async function createMissionRecord(input, options = {}) {
  const root = options.root || resolveMissionOrchestratorRoot(options.env || process.env);
  if (!root) throw new Error('Mission orchestrator directory is not configured.');
  const state = withStoreMetadata(createMissionOrchestratorState(input, options), {
    createdBy: text(options.createdBy, 'stephanos-server'),
    lastEventId: '',
  });
  const paths = missionPaths(root, state.missionId);
  await mkdir(paths.root, { recursive: true });
  const owner = legacyMissionOwner(paths.safeId);
  if (!owner) return persistMissionCreation(state, paths, options);
  const lock = missionPaths(root, owner).lockPath;
  const handle = await acquireLock(lock);
  try {
    await assertNoOtherIdentity(paths);
    try {
      await readFile(paths.eventPath);
      throw new Error('LEGACY_MISSION_HISTORY_OCCUPIED');
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
    return await persistMissionCreation(state, paths, options);
  } finally { await releaseLock(handle,lock); }
}

// This records uncertainty; it does not recover, retry, release or allocate.
// The original custodian must reconcile persisted state, the exact creation
// audit line and the derived snapshot under the existing mission lock.
function missionCreationHold(state, stage, statePersistenceProven, cause) {
  return Object.assign(new Error('MISSION_CREATION_RECONCILIATION_REQUIRED', { cause }), {
    code: 'MISSION_CREATION_RECONCILIATION_REQUIRED',
    missionId: state.missionId, stage, statePersistenceProven,
    replayAllowed: false, releaseAllowed: false,
  });
}

const CREATION_PENDING_KEY = 'pendingMissionCreationV1';
function missionCreationIsPending(state) {
  return Object.hasOwn(state?.storeMetadata ?? {}, CREATION_PENDING_KEY);
}
function requireMissionCreationSettled(state) {
  if (missionCreationIsPending(state))
    throw missionCreationHold(state, 'CREATION_COMMIT_PENDING', true);
}
function projectMissionCreationHold(state) {
  if (!missionCreationIsPending(state)) return state;
  return { ...state, currentPhase: 'BLOCKED', finalVerdict: 'MISSION_CREATION_RECONCILIATION_REQUIRED',
    blockers: [...new Set([...(Array.isArray(state.blockers) ? state.blockers : []),
      'MISSION_CREATION_RECONCILIATION_REQUIRED'])] };
}
async function persistMissionCreation(state, paths, options) {
  const exactEvent = { eventId: `created-${state.missionId}`, eventType: 'MISSION_CREATED',
    missionId: state.missionId, timestamp: state.createdAt,
    summary: 'Mission created through bounded intent intake.' };
  // Persist an incumbent intent before any audit/snapshot effect. A crash or
  // partial caller failure may not turn this exact identity into runnable work.
  const pending = withStoreMetadata(state, { [CREATION_PENDING_KEY]: {
    schemaVersion: 'stephanos.pending-mission-creation.v1', exactEvent,
    expectedSnapshot: Boolean(options.snapshotRoot || resolveMissionOperationsSnapshotRoot(options.env || process.env)),
  } });
  try {
    await writeFile(paths.statePath, `${JSON.stringify(pending, null, 2)}\n`, { encoding: 'utf8', flag: 'wx', flush: true });
  } catch (error) {
    if (error?.code === 'EEXIST') throw new Error(`Mission already exists: ${state.missionId}`);
    // An exclusive write can leave a newly allocated partial file even on error.
    throw missionCreationHold(state, 'STATE_WRITE_EFFECT_UNPROVEN', false, error);
  }
  try {
    await appendFile(paths.eventPath, `${JSON.stringify(exactEvent)}\n`, { encoding: 'utf8', flush: true });
  } catch (error) {
    throw missionCreationHold(state, 'CREATION_AUDIT_EFFECT_UNPROVEN', true, error);
  }
  let snapshot;
  try {
    snapshot = await publishSnapshot(state, options.snapshotRoot || resolveMissionOperationsSnapshotRoot(options.env || process.env), { durable: true });
  } catch (error) {
    throw missionCreationHold(state, 'CREATION_SNAPSHOT_EFFECT_UNPROVEN', true, error);
  }
  try {
    await atomicWriteJson(paths.statePath, state, { durable: true });
  } catch (error) {
    throw missionCreationHold(state, 'CREATION_FINALIZATION_EFFECT_UNPROVEN', true, error);
  }
  return { state, statePath: paths.statePath, eventPath: paths.eventPath, snapshot };
}


const MAX_ORIGINAL_CREATION_STATE_BYTES = 256 * 1024;
const MAX_ORIGINAL_CREATION_AUDIT_BYTES = 16 * 1024;
const MAX_ORIGINAL_CREATION_SNAPSHOT_BYTES = 512 * 1024;

function sourceFingerprint(s) {
  return [s.dev, s.ino, s.mode, s.size, s.mtimeNs, s.ctimeNs].map(String).join(':');
}

async function readRetainedCreationFile(file, bound) {
  let before;
  try { before = await lstat(file, { bigint: true }); }
  catch (error) { if (error?.code === 'ENOENT') return { kind: 'unobserved' }; throw error; }
  if (!before.isFile() || before.size > BigInt(bound)) return { kind: 'ambiguous' };
  const h = await open(file, 'r');
  try {
    const stamp = sourceFingerprint(before);
    if (stamp !== sourceFingerprint(await h.stat({ bigint: true }))) return { kind: 'ambiguous' };
    const bytes = Buffer.alloc(Number(before.size) + 1);
    const { bytesRead } = await h.read(bytes, 0, bytes.length, 0);
    if (bytesRead !== Number(before.size)
        || stamp !== sourceFingerprint(await h.stat({ bigint: true }))
        || stamp !== sourceFingerprint(await lstat(file, { bigint: true }))) return { kind: 'ambiguous' };
    const value = bytes.subarray(0, bytesRead);
    const raw = value.toString('utf8');
    if (!Buffer.from(raw, 'utf8').equals(value)) return { kind: 'ambiguous' };
    return { kind: 'observed', raw, stamp, digest: sha256(raw) };
  } finally { await h.close(); }
}

async function readRetainedCreationFileConservatively(file, bound) {
  try { return await readRetainedCreationFile(file, bound); }
  catch { return { kind: 'ambiguous' }; } // A raced read or I/O error cannot prove absence.
}
function retainedCreationDecision(reason, detail = {}) {
  return Object.freeze({ ok: false, reason, replayAllowed: false, releaseAllowed: false,
    sourceMutationAllowed: false, ...detail });
}

async function inspectRetainedCreation(paths, snapshotRoot) {
  const missionId = paths.safeId;
  const hold = reason => ({ result: retainedCreationDecision(reason, { missionId }) });
  const st = await readRetainedCreationFileConservatively(paths.statePath, MAX_ORIGINAL_CREATION_STATE_BYTES);
  if (st.kind !== 'observed') return hold('ORIGINAL_CREATION_STATE_UNPROVEN');
  let state;
  try { state = JSON.parse(st.raw); } catch { return hold('ORIGINAL_CREATION_STATE_AMBIGUOUS'); }
  if (!state || state.missionId !== missionId || state.revision !== 0
      || state.updatedAt !== state.createdAt || !Number.isFinite(Date.parse(state.createdAt))
      || state.storeMetadata?.lastEventId !== ''
      || !Array.isArray(state.storeMetadata?.processedEventIds) || state.storeMetadata.processedEventIds.length !== 0)
    return hold('ORIGINAL_CREATION_NOT_EXACT_INITIAL_STATE');
  const marked = missionCreationIsPending(state);
  const exactEvent = { eventId: 'created-' + missionId, eventType: 'MISSION_CREATED',
    missionId, timestamp: state.createdAt, summary: 'Mission created through bounded intent intake.' };
  if (marked) {
    const marker = state.storeMetadata[CREATION_PENDING_KEY];
    if (marker?.schemaVersion !== 'stephanos.pending-mission-creation.v1'
        || marker.expectedSnapshot !== true || !isDeepStrictEqual(marker.exactEvent, exactEvent))
      return hold('ORIGINAL_CREATION_MARKER_AMBIGUOUS');
  }
  const jl = await readRetainedCreationFileConservatively(paths.eventPath, MAX_ORIGINAL_CREATION_AUDIT_BYTES);
  if (jl.kind === 'unobserved') return hold('ORIGINAL_CREATION_AUDIT_UNOBSERVED');
  if (jl.kind !== 'observed' || jl.raw !== JSON.stringify(exactEvent) + '\n')
    return hold('ORIGINAL_CREATION_AUDIT_AMBIGUOUS');
  if (!snapshotRoot) return hold('ORIGINAL_CREATION_SNAPSHOT_UNPROVEN');
  const sn = await readRetainedCreationFileConservatively(snapshotPathFor(missionId, snapshotRoot), MAX_ORIGINAL_CREATION_SNAPSHOT_BYTES);
  if (sn.kind !== 'observed') return hold('ORIGINAL_CREATION_SNAPSHOT_UNPROVEN');
  const clean = structuredClone(state);
  delete clean.storeMetadata[CREATION_PENDING_KEY];
  let reconstructed;
  try {
    reconstructed = withStoreMetadata(createMissionOrchestratorState({
      ...clean, branch: clean.git?.branch, worktreePath: clean.git?.worktreePath,
    }, { now: new Date(clean.createdAt) }), { lastEventId: '', createdBy: clean.storeMetadata?.createdBy });
  } catch { return hold('ORIGINAL_CREATION_NOT_EXACT_INITIAL_STATE'); }
  if (!isDeepStrictEqual(reconstructed, clean)) return hold('ORIGINAL_CREATION_NOT_EXACT_INITIAL_STATE');
  let snap;
  try { snap = JSON.parse(sn.raw); } catch { return hold('ORIGINAL_CREATION_SNAPSHOT_AMBIGUOUS'); }
  if (!isDeepStrictEqual(snap, buildMissionOperationsSnapshot(clean)))
    return hold('ORIGINAL_CREATION_SNAPSHOT_IDENTITY_MISMATCH');
  const witness = Object.freeze({ missionId, stateSha256: st.digest, auditSha256: jl.digest,
    snapshotSha256: sn.digest, createdAt: state.createdAt, marked });
  return { result: retainedCreationDecision(marked ? 'ORIGINAL_CREATION_EXACT_COMMIT_CANDIDATE'
    : 'ORIGINAL_CREATION_HISTORICALLY_COMPLETE_READ_ONLY', { missionId, witness }),
    clean, identities: [st.stamp, jl.stamp, sn.stamp] };
}

export async function inspectRetainedOriginalMissionCreation(missionId, options = {}) {
  const root = options.root || resolveMissionOrchestratorRoot(options.env || process.env);
  if (!root || legacyMissionOwner(safeMissionId(missionId)) !== 'critical-2002-goal-building-self-hosting')
    return retainedCreationDecision('ORIGINAL_CREATION_SCOPE_UNAVAILABLE');
  return (await inspectRetainedCreation(missionPaths(root, missionId),
    options.snapshotRoot || resolveMissionOperationsSnapshotRoot(options.env || process.env))).result;
}

// No HTTP/automation registration. The existing native custodian must bind its
// authorized verifier. This operation cannot append or fabricate any old effect.
export async function finalizeRetainedOriginalMissionCreation(input = {}, options = {}) {
  const missionId = safeMissionId(input.missionId);
  const originalAttemptId = text(input.originalAttemptId);
  const authorize = options.authorizeOriginalMissionCreationFinalization;
  const canonicalLeaseFence = options.withOriginalSourceLeaseFenceGuard;
  if (legacyMissionOwner(missionId) !== 'critical-2002-goal-building-self-hosting'
      || !/^[a-z0-9][a-z0-9._:-]{7,160}$/i.test(originalAttemptId)
      || typeof authorize !== 'function' || typeof canonicalLeaseFence !== 'function') return retainedCreationDecision('ORIGINAL_CREATION_CUSTODY_REQUIRED', { missionId });
  const root = options.root || resolveMissionOrchestratorRoot(options.env || process.env);
  if (!root) return retainedCreationDecision('ORIGINAL_CREATION_SCOPE_UNAVAILABLE', { missionId });
  const paths = missionPaths(root, missionId);
  const snapshotRoot = options.snapshotRoot || resolveMissionOperationsSnapshotRoot(options.env || process.env);
  const lock = await acquireLock(paths.lockPath);
  try {
    let entered = false;
    // Mission lock first; canonical source-lease operation lock second.
    return await canonicalLeaseFence(async () => {
    if (entered) return retainedCreationDecision('ORIGINAL_CREATION_FENCE_REENTRY_REFUSED', { missionId });
    entered = true;
    await assertNoOtherIdentity(paths);
    const before = await inspectRetainedCreation(paths, snapshotRoot);
    if (before.result.reason !== 'ORIGINAL_CREATION_EXACT_COMMIT_CANDIDATE') return before.result;
    const auth = await authorize(Object.freeze({ missionId, originalAttemptId, ...before.result.witness }));
    const expected = before.result.witness;
    if (auth?.schemaVersion !== 'stephanos.authorization.original-mission-creation-finalization.v1'
        || auth.missionId !== missionId || auth.originalAttemptId !== originalAttemptId
        || auth.exclusiveCustodyProven !== true || auth.finalizeMarkerOnly !== true
        || !Number.isFinite(Date.parse(auth.expiresAtUtc)) || Date.parse(auth.expiresAtUtc) <= Date.now()
        || auth.stateSha256 !== expected.stateSha256 || auth.auditSha256 !== expected.auditSha256
        || auth.snapshotSha256 !== expected.snapshotSha256)
      return retainedCreationDecision('ORIGINAL_CREATION_CUSTODY_UNPROVEN', { missionId });
    const again = await inspectRetainedCreation(paths, snapshotRoot);
    if (again.result.reason !== 'ORIGINAL_CREATION_EXACT_COMMIT_CANDIDATE'
        || !isDeepStrictEqual(again.result.witness, expected)
        || !isDeepStrictEqual(again.identities, before.identities))
      return retainedCreationDecision('ORIGINAL_CREATION_EVIDENCE_CHANGED', { missionId });
    if (Date.parse(auth.expiresAtUtc) <= Date.now())
      return retainedCreationDecision('ORIGINAL_CREATION_CUSTODY_EXPIRED', { missionId });
    try { await atomicWriteJson(paths.statePath, before.clean, { durable: true }); }
    catch (error) { throw missionCreationHold(before.clean, 'CREATION_FINALIZATION_EFFECT_UNPROVEN', true, error); }
    const done = await inspectRetainedCreation(paths, snapshotRoot);
    if (done.result.reason !== 'ORIGINAL_CREATION_HISTORICALLY_COMPLETE_READ_ONLY'
        || done.result.witness.stateSha256 !== sha256(JSON.stringify(before.clean, null, 2) + String.fromCharCode(10))
        || done.result.witness.auditSha256 !== expected.auditSha256
        || done.result.witness.snapshotSha256 !== expected.snapshotSha256)
      throw missionCreationHold(before.clean, 'CREATION_FINALIZATION_EFFECT_UNPROVEN', true);
    return Object.freeze({ ok: true, reason: 'ORIGINAL_CREATION_MARKER_FINALIZED', missionId,
      originalAttemptId, replayAllowed: false, releaseAllowed: false, sourceMutationAllowed: false });
    });
  } finally { await releaseLock(lock, paths.lockPath); }
}

export async function readMissionRecord(missionId, options = {}) {
  const root = options.root || resolveMissionOrchestratorRoot(options.env || process.env);
  if (!root) throw new Error('Mission orchestrator directory is not configured.');
  const paths = missionPaths(root, missionId);
  const state = JSON.parse(await readFile(paths.statePath, 'utf8'));
  return { state: projectMissionCreationHold(state), statePath: paths.statePath, eventPath: paths.eventPath };
}

export async function listMissionRecords(options = {}) {
  const root = options.root || resolveMissionOrchestratorRoot(options.env || process.env);
  if (!root) return [];
  let entries;
  try {
    entries = await readdir(root, { withFileTypes: true });
  } catch (error) {
    if (error?.code === 'ENOENT') return [];
    throw error;
  }
  const states = [];
  for (const entry of entries.filter((candidate) => candidate.isFile() && candidate.name.endsWith('.state.json'))) {
    try {
      const state = JSON.parse(await readFile(join(root, entry.name), 'utf8'));
      states.push(projectMissionCreationHold(state));
    } catch {
      states.push({
        missionId: basename(entry.name, '.state.json'),
        currentPhase: 'BLOCKED',
        finalVerdict: 'STATE_READ_FAILED',
        blockers: ['Mission state file could not be read.'],
        updatedAt: '',
      });
    }
  }
  return states.sort((left, right) => Date.parse(right.updatedAt || 0) - Date.parse(left.updatedAt || 0));
}

export async function runWithMissionStatePrecondition(
  missionId,
  precondition,
  operation,
  options = {},
) {
  if (typeof operation !== 'function') {
    throw new TypeError('Mission state precondition operation must be a function.');
  }
  const root = options.root || resolveMissionOrchestratorRoot(options.env || process.env);
  if (!root) throw new Error('Mission orchestrator directory is not configured.');
  const paths = missionPaths(root, missionId);
  await mkdir(paths.root, { recursive: true });
  const lockHandle = await acquireLock(paths.lockPath);
  // Observe only this incumbent cooperative mission lock. The callback still
  // must authenticate its exact assignment/state and use the existing source
  // operation fence; this is neither mutation nor reservation authority.
  let active=true;
  const missionLockObservation=Object.freeze({
    assertStillHeld() {
      return active && observeOwnedMissionLockSynchronously(lockHandle,paths.lockPath);
    },
    async verifyStillHeld() {
      if(!active)return false;
      try {
        const owned=sameOwnedMissionLock(await lockHandle.stat({bigint:true}),
          await lstat(paths.lockPath,{bigint:true}));
        return active && owned;
      } catch { return false; }
    },
  });
  try {
    await assertNoOtherIdentity(paths);
    const stored = JSON.parse(await readFile(paths.statePath, 'utf8'));
    requireMissionCreationSettled(stored);
    const current = await reconcilePendingQuarantineAudit(stored, paths, options);
    if (current.storeMetadata?.pendingWorkerPickupAuditV1)
      throw new Error('MISSION_WORKER_PICKUP_AUDIT_RECOVERY_REQUIRED');
    if (missionStatePreconditionFailed(current, precondition)) {
      return {
        state: current,
        preconditionFailed: true,
        reason: 'MISSION_STATE_PRECONDITION_FAILED',
        result: null,
      };
    }
    return {
      state: current,
      preconditionFailed: false,
      reason: '',
      result: await operation(current,missionLockObservation),
    };
  } finally {
    active=false;
    await releaseLock(lockHandle, paths.lockPath);
  }
}

// The signed executor can run outside queue pickup. Serialize its write
// sequence with retirement using the same original-owner mission lock.
export async function runWithOriginalMissionWriteFence(missionId, operation, options = {}) {
  const id = safeMissionId(missionId);
  if (!legacyMissionOwner(id)) return operation();
  const admitted = await runWithMissionStatePrecondition(id, {}, current => {
    if (current.missionId !== id || current.cancelled === true
        || ['CANCELLED', 'COMPLETE'].includes(current.currentPhase)
        || current.continuity?.parkingStatus !== 'ACTIVE') {
      throw new Error('ORIGINAL_MISSION_WRITE_NOT_ACTIVE');
    }
    return operation();
  }, options);
  if (admitted.preconditionFailed) throw new Error('ORIGINAL_MISSION_WRITE_NOT_ACTIVE');
  return admitted.result;
}

// One pure reducer for normal commits and read-only verification of an
// already committed tail. Reconstructing state never runs a producer.
function deriveStoredTransition(current, preparedEvent, options, originalSourceAttemptFence) {
  const { eventId } = preparedEvent;
  const processedEventIds = Array.isArray(current.storeMetadata?.processedEventIds)
    ? current.storeMetadata.processedEventIds : [];
  const quarantine = preparedEvent.originalSourceQuarantineRequested === true;
  const logEvent = sanitizeEventForLog(preparedEvent);
  const serial = JSON.stringify(logEvent);
  const transitioned = applyMissionOrchestratorEvent(current, preparedEvent, options);
  const failedResultIdentity = current.dispatch?.status === 'running'
    && preparedEvent.adapter === current.dispatch?.adapter
    && transitioned.dispatch?.status === 'failed'
    ? failedMissionWorkerResultIdentityV1(preparedEvent) : '';
  return withStoreMetadata(transitioned, {
    ...(text(preparedEvent.eventType).toUpperCase() === 'AGENT_RESULT_RECEIVED'
      ? { lastFailedWorkerResultIdentityV1: failedResultIdentity } : {}),
    ...(originalSourceAttemptFence ? { originalSourceAttemptFence } : {}),
    processedEventIds: [...processedEventIds, eventId].slice(-1000),
    lastEventId: eventId,
    ...(quarantine ? { pendingQuarantineAuditEvent: {
      schemaVersion: PENDING_QUARANTINE_AUDIT_SCHEMA,
      eventId, eventSha256: sha256(serial), event: logEvent,
    } } : {}),
  });
}

async function readPickupAuditV1(path, maximum) {
  const stat = await lstat(path);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size < 1 || stat.size > maximum)
    throw new Error('MISSION_WORKER_PICKUP_AUDIT_UNPROVEN');
  const bytes = await readFile(path);
  if (bytes.length !== stat.size || bytes.at(-1) !== 10)
    throw new Error('MISSION_WORKER_PICKUP_AUDIT_UNPROVEN');
  return bytes;
}

async function finishPickupAuditV1(path, prefix, line, options) {
  const expected = Buffer.concat([prefix,line]);
  const append = options.appendMissionAuditFile || appendFile;
  for(let attempt=0;attempt<=2;attempt++) {
    await options.recheckPickupClaim();
    const observed = await readPickupAuditV1(path, MAX_MISSION_AUDIT_BYTES);
    options.assertClaimCustody?.();
    if (observed.equals(expected)) {
      // Lost append acknowledgement: verify bytes and ensure the exact audit
      // is durable before returning a single pickup to this invocation.
      const handle = await open(path,'r+');
      try { await handle.sync(); } finally { await handle.close(); }
      return;
    }
    if (!observed.equals(prefix)) throw new Error('MISSION_WORKER_PICKUP_AUDIT_MOVED');
    if (attempt === 2) throw new Error('MISSION_WORKER_PICKUP_AUDIT_RETRY_EXHAUSTED');
    try { await append(path,line,{flush:true}); }
    catch { /* Observe exact durable bytes before retrying or holding. */ continue; }
    await options.recheckPickupClaim();
    if (!(await readPickupAuditV1(path, MAX_MISSION_AUDIT_BYTES)).equals(expected))
      throw new Error('MISSION_WORKER_PICKUP_AUDIT_NOT_DURABLE');
    return;
  }
}

export async function appendMissionEvent(missionId, event, options = {}) {
  const root = options.root || resolveMissionOrchestratorRoot(options.env || process.env);
  if (!root) throw new Error('Mission orchestrator directory is not configured.');
  const paths = missionPaths(root, missionId);
  await mkdir(paths.root, { recursive: true });
  const lockHandle = await acquireLock(paths.lockPath);
  try {
    await assertNoOtherIdentity(paths);
    const stored = JSON.parse(await readFile(paths.statePath, 'utf8'));
    requireMissionCreationSettled(stored);
    const current = await reconcilePendingQuarantineAudit(stored, paths, options);
    // Generic duplicate/event requests cannot replay an unresolved pickup.
    // Only its original held processing owner may finish the retained audit.
    if (current.storeMetadata?.pendingWorkerPickupAuditV1)
      throw new Error('MISSION_WORKER_PICKUP_AUDIT_RECOVERY_REQUIRED');
    // Do not advance away from the only revision that can finish this attempt.
    const parking = current.storeMetadata?.manualWorktreeParkingV1;
    if (parking && parking.projectionPending !== false)
      throw new Error('MANUAL_WORKTREE_PROJECTION_PENDING');
    if (current.storeMetadata?.supervisedRecoveryMaintenance
        && event.eventType !== 'MISSION_CANCELLED') {
      // Preserve the exact reserved revision against stale repair/retry/result
      // snapshots. Only the separately proven cancellation may advance it.
      throw new Error('ORIGINAL_SOURCE_ATTEMPT_FENCED');
    }
    const eventId = safeEventId(event.eventId);
    const processedEventIds = Array.isArray(current.storeMetadata?.processedEventIds)
      ? current.storeMetadata.processedEventIds
      : [];
    if (processedEventIds.includes(eventId)) {
      return { state: current, duplicate: true, eventId, snapshot: { published: false, path: '' } };
    }
    if (missionStatePreconditionFailed(current, event)) {
      return {
        state: current,
        duplicate: false,
        eventId,
        preconditionFailed: true,
        reason: 'MISSION_STATE_PRECONDITION_FAILED',
        snapshot: { published: false, path: '' },
      };
    }

    const preparedEvent = {
      ...event,
      eventId,
      missionId: safeMissionId(missionId),
    };
    // Preserve the exact reducer time for subsequent projection verification.
    if (parking && !preparedEvent.timestamp)
      preparedEvent.timestamp = (options.now instanceof Date ? options.now : new Date()).toISOString();
    const knownPatchRetry = text(preparedEvent.eventType).toUpperCase() === 'AGENT_FAILURE_RETRY_ADMITTED'
      && ((current.missionId === KNOWN_MALFORMED_PATCH_REPAIR_V1.missionId
        && current.blockers?.includes(KNOWN_MALFORMED_PATCH_REPAIR_V1.blocker))
        || preparedEvent.retryKnownMalformedPatchProof !== undefined);
    if (knownPatchRetry) {
      // A JSON event cannot promote caller-provided source/terminal claims.
      // The server callback rechecks custody, owner plan and current source,
      // then preserves the original worktree while this mission lock is held.
      if (typeof options.authorizeKnownMalformedPatchRetry !== 'function') {
        throw new Error('KNOWN_MALFORMED_PATCH_RETRY_AUTHENTICATOR_REQUIRED');
      }
      const proof = await options.authorizeKnownMalformedPatchRetry(structuredClone(current), structuredClone(preparedEvent));
      if (!knownMalformedPatchEvidenceMatchesV1(proof, current, preparedEvent.retryPlanSourceHead)) {
        throw new Error('KNOWN_MALFORMED_PATCH_RETRY_AUTHENTICATION_FAILED');
      }
      preparedEvent.retryKnownMalformedPatchProof = proof;
    }
    if (preparedEvent.eventType === 'OPERATOR_APPROVAL_RECORDED') {
      preparedEvent.approvalTokenHash = sha256(preparedEvent.approvalToken);
    }
    const commit = async () => {
      if (text(preparedEvent.eventType).toUpperCase() === 'EXTERNAL_PULL_REQUEST_MERGE_OBSERVED') {
        // JSON events from generic clients cannot manufacture observation trust.
        if (typeof options.authorizeExternalMergeObservation !== 'function') {
          throw new Error('EXTERNAL_MERGE_OBSERVER_REQUIRED');
        }
        await options.authorizeExternalMergeObservation(current);
      }
      let originalSourceAttemptFence = current.storeMetadata?.originalSourceAttemptFence;
      if (preparedEvent.originalSourceQuarantineRequested === true) {
        if (preparedEvent.eventType !== 'MISSION_CANCELLED'
            || typeof options.proveOriginalSourceQuarantine !== 'function') {
          throw new Error('ORIGINAL_SOURCE_QUARANTINE_PROOF_REQUIRED');
        }
        originalSourceAttemptFence = await options.proveOriginalSourceQuarantine(current);
        preparedEvent.originalSourceAttemptFence = originalSourceAttemptFence;
      }
      const quarantine = preparedEvent.originalSourceQuarantineRequested === true;
      const logEvent = sanitizeEventForLog(preparedEvent);
      const serial = JSON.stringify(logEvent);
      if (quarantine && Buffer.byteLength(serial) > MAX_QUARANTINE_AUDIT_BYTES) {
        throw new Error('ORIGINAL_QUARANTINE_AUDIT_EVENT_UNBOUNDED');
      }
      const next = deriveStoredTransition(current, preparedEvent, options, originalSourceAttemptFence);
      const pickup = preparedEvent.eventType === 'AGENT_DISPATCHED'
        && preparedEvent.eventId.startsWith('pickup-')
        && current.dispatch?.status === 'pending' && next.dispatch?.status === 'running'
        && typeof options.recheckPickupClaim === 'function';
      if (pickup && (!/^[a-f0-9]{64}$/.test(options.pickupClaimIdentity?.sha256 ?? '')
        || !/^\d+$/.test(options.pickupClaimIdentity?.device ?? '')
        || !/^[1-9]\d*$/.test(options.pickupClaimIdentity?.fileId ?? ''))) {
        throw new Error('MISSION_WORKER_PICKUP_FILE_CUSTODY_UNPROVEN');
      }
      const pickupLine = pickup ? Buffer.from(serial + '\n','utf8') : null;
      const pickupPrefix = pickup
        ? await readPickupAuditV1(paths.eventPath, MAX_MISSION_AUDIT_BYTES - pickupLine.length) : null;
      if (pickup) await options.recheckPickupClaim();
      // A result collector may have waited for the mission lock/audit I/O.
      if (options.assertResultCustody) options.assertResultCustody(current, preparedEvent);
      if (text(preparedEvent.eventType).toUpperCase() === 'AGENT_DISPATCHED' && options.assertClaimCustody)
        options.assertClaimCustody();
      const initial = pickup ? withStoreMetadata(next, { pendingWorkerPickupAuditV1: {
        schemaVersion: 'stephanos.worker-pickup-audit-pending.v1',
        missionId: paths.safeId, eventId, revision: next.revision,
        originalRevision: current.revision, originalPhase: current.currentPhase,
        pickupIdentity: options.pickupClaimIdentity,
        prefixSha256: createHash('sha256').update(pickupPrefix).digest('hex'),
        eventSha256: createHash('sha256').update(pickupLine).digest('hex'), event: logEvent,
      } }) : next;
      await atomicWriteJson(paths.statePath, initial, pickup ? {durable:true} : undefined);
      const completed = quarantine
        ? await reconcilePendingQuarantineAudit(next, paths, options)
        : next;
      if (pickup) await finishPickupAuditV1(paths.eventPath,pickupPrefix,pickupLine,options);
      else if (!quarantine) await appendFile(paths.eventPath, serial + '\n', 'utf8');
      const snapshotRoot = options.snapshotRoot || resolveMissionOperationsSnapshotRoot(options.env || process.env);
      let snapshot;
      try {snapshot = await publishSnapshot(completed, snapshotRoot, {durable:pickup});}
      catch(error) {
        if (!pickup) throw error;
        // Retry the projection only; never reapply the transition or event.
        await options.recheckPickupClaim();
        options.assertClaimCustody?.();
        snapshot = await publishSnapshot(completed, snapshotRoot, {durable:true});
      }
      if (pickup) {
        await options.recheckPickupClaim();
        options.assertClaimCustody?.();
        await atomicWriteJson(paths.statePath, completed, {durable:true});
      }
      return { state: completed, duplicate: false, eventId, snapshot };
    };
    if (preparedEvent.originalSourceQuarantineRequested === true) {
      if (typeof options.withOriginalSourceLeaseFenceGuard !== 'function') {
        throw new Error('ORIGINAL_SOURCE_LEASE_FENCE_GUARD_REQUIRED');
      }
      return await options.withOriginalSourceLeaseFenceGuard(commit);
    }
    return await commit();
  } finally {
    await releaseLock(lockHandle, paths.lockPath);
  }
}

const MANUAL_WORKTREE_PARKING_SCHEMA = 'stephanos.manual-worktree-parking.v1';
const MAX_MANUAL_WORKTREE_PREIMAGE_BYTES = 128 * 1024;

// Derive the entire committed record from the original hash-bound preimage.
// Retained metadata is a locator, never permission to accept a moved record.
function deriveManualWorktreeParking(missionId, originalStateBytes, stateSha256, journalSha256, timestamp, fail) {
  if (typeof originalStateBytes !== 'string'
      || Buffer.byteLength(originalStateBytes) > MAX_MANUAL_WORKTREE_PREIMAGE_BYTES
      || sha256(originalStateBytes) !== stateSha256) fail('PREIMAGE_INVALID');
  let state;
  try { state = JSON.parse(originalStateBytes); } catch { fail('PREIMAGE_INVALID'); }
  const meta = state?.storeMetadata;
  if (state?.missionId !== missionId || state.currentPhase !== 'WORKTREE_READY'
      || state.revision !== 3 || state.activeWriter !== 'none'
      || state.timeline?.at(-1)?.eventType !== 'WORKTREE_CREATED_MANUALLY'
      || state.dispatch?.status !== 'ready' || !state.git?.worktreeReady
      || !Array.isArray(meta?.processedEventIds)
      || Object.hasOwn(meta, 'manualWorktreeParkingV1')
      || meta.programmeReservationV1 || meta.pendingQuarantineAuditEvent || meta.originalSourceAttemptFence
      || meta.supervisedRecoveryMaintenance) fail('PRECONDITION');
  const time = Date.parse(timestamp);
  if (!Number.isFinite(time) || new Date(time).toISOString() !== timestamp
      || time > Date.now() || time <= Date.parse(state.updatedAt)) fail('TIMESTAMP');
  const attemptId = sha256([missionId, stateSha256, journalSha256].join('/'));
  const key = attemptId.slice(0,32);
  const reason = 'Manual worktree has no canonical reentry or worker assignment. Preserve the worktree for its owner.';
  const events = [
    { eventId: 'manual-block-' + key, missionId, eventType: 'MISSION_BLOCKED',
      expectedRevision: 3, expectedCurrentPhase: 'WORKTREE_READY', timestamp, reason,
      stateSha256, journalSha256, summary: reason },
    { eventId: 'manual-park-' + key, missionId, eventType: 'MISSION_PARKED_FOR_REPAIR',
      expectedRevision: 4, expectedCurrentPhase: 'BLOCKED', timestamp, reason,
      repairOwner: 'goal-building-agent', repairRef: '#2002',
      receipt: { receiptId: 'manual-idle-' + key, requirement: 'blocked mission construction claim release',
        source: 'critical-backlog-conveyor', evidenceType: 'scheduler-parking-admission',
        verified: true, createdAt: timestamp, exitCode: 0 },
      summary: 'Park the conflicting manual transition for canonical repair.' },
  ];
  let next = state;
  for (const event of events) {
    if (missionStatePreconditionFailed(next,event) || meta.processedEventIds.includes(event.eventId))
      fail('EVENT_CONFLICT');
    next = applyMissionOrchestratorEvent(next,event);
  }
  const retained = { schemaVersion:MANUAL_WORKTREE_PARKING_SCHEMA, missionId, attemptId,
    stateSha256, journalSha256, timestamp, originalStateBytes, projectionPending:true };
  next = withStoreMetadata(next, {
    processedEventIds: [...meta.processedEventIds, ...events.map(event => event.eventId)],
    lastEventId: events[1].eventId,
    manualWorktreeParkingV1: retained,
  });
  if (next.currentPhase !== 'BLOCKED' || next.revision !== 5
      || next.continuity.parkingStatus !== 'PARKED_BLOCKED'
      || next.evidenceReceipts.at(-1)?.receiptId !== events[1].receipt.receiptId)
    fail('TRANSITION_INVALID');
  const completed = structuredClone(next);
  completed.storeMetadata.manualWorktreeParkingV1.projectionPending = false;
  return { state, next, completed, events };
}

// Authenticate a later revision against the original committed prefix and
// every subsequent journal row. A non-replayable or incomplete tail is a hold.
// Never persist a reconstructed state or reissue a lifecycle effect.
function verifyParkingSuccessor(completed, lines, current, fail) {
  if (current.revision !== lines.length || current.revision <= completed.revision
      || current.storeMetadata.manualWorktreeParkingV1.projectionPending !== false)
    fail('COMMITTED_STATE_INVALID');
  let derived = completed;
  for (const row of lines.slice(5)) {
    let event;
    try { event = JSON.parse(row); } catch { fail('JOURNAL_INVALID'); }
    if (JSON.stringify(event) !== row || event?.missionId !== current.missionId
        || typeof event.eventId !== 'string' || !EVENT_ID_PATTERN.test(event.eventId) || !event.eventType
        || derived.storeMetadata.processedEventIds.includes(event.eventId)
        || missionStatePreconditionFailed(derived, event)
        || !Number.isFinite(Date.parse(event.timestamp))
        || event.originalSourceQuarantineRequested || event.approvalToken === '[REDACTED]')
      fail('JOURNAL_CONFLICT');
    derived = deriveStoredTransition(derived, event, {}, undefined);
  }
  if (!isDeepStrictEqual(derived, current)) fail('COMMITTED_STATE_INVALID');
}

// The caller holds both existing locks. Only the current projection can
// change here. No state, journal, receipt, lease or marker writes.
async function convergeParkingSnapshot(current, paths, snapshotRoot, journal, fail) {
  const committed = await readFile(paths.statePath, 'utf8');
  if (!isDeepStrictEqual(JSON.parse(committed), current)
      || await readFile(paths.eventPath, 'utf8') !== journal) fail('READBACK_FAILED');
  // Even a readable pending snapshot must pass the durable writer again.
  const publish = current.storeMetadata.manualWorktreeParkingV1.projectionPending
    || !await missionSnapshotMatches(current, snapshotRoot);
  if (await readFile(paths.statePath, 'utf8') !== committed
      || await readFile(paths.eventPath, 'utf8') !== journal) fail('COMMIT_MOVED');
  const snapshot = publish
    ? await publishSnapshot(current, snapshotRoot)
    : {published:false, path:snapshotPathFor(current.missionId, snapshotRoot)};
  if (!await missionSnapshotMatches(current, snapshotRoot)
      || await readFile(paths.statePath, 'utf8') !== committed
      || await readFile(paths.eventPath, 'utf8') !== journal) fail('PROJECTION_READBACK_FAILED');
  return snapshot;
}

// Commit both existing lifecycle events as one visibility change, retaining the
// exact attempt with the state. A replay can finish its projection, never replay
// lifecycle events or infer provenance for an older unmarked revision-five state.
export async function reconcileManualWorktreeParking(missionId, {
  root, snapshotRoot, stateSha256, journalSha256, withLeaseGuard, assertIdle,
  withMigrationObservation,
}) {
  const fail = code => { throw new Error('MANUAL_WORKTREE_' + code); };
  if (!root || !snapshotRoot || !/^[a-f0-9]{64}$/.test(stateSha256)
      || !/^[a-f0-9]{64}$/.test(journalSha256)
      || typeof withLeaseGuard !== 'function')
    fail('CUSTODY_REQUIRED');
  const paths = missionPaths(root, missionId);
  const handle = await acquireLock(paths.lockPath);
  try {
    return await withLeaseGuard(async () => {
      if (missionId !== legacyMissionOwner(missionId) || !missionId) fail('OWNER_INVALID');
      await assertNoOtherIdentity(paths, missionId);
      const stateBytes = await readFile(paths.statePath, 'utf8');
      let current;
      try { current = JSON.parse(stateBytes); } catch { fail('STATE_INVALID'); }
      const replay = sha256(stateBytes) !== stateSha256;
      const retained = current?.storeMetadata?.manualWorktreeParkingV1;
      if (replay && (retained?.schemaVersion !== MANUAL_WORKTREE_PARKING_SCHEMA
          || retained.missionId !== missionId || retained.stateSha256 !== stateSha256
          || retained.journalSha256 !== journalSha256
          || typeof retained.projectionPending !== 'boolean')) fail('STATE_MOVED');
      const journal = await readFile(paths.eventPath, 'utf8');
      if (!journal.endsWith('\n') || Buffer.byteLength(journal) > MAX_MISSION_AUDIT_BYTES)
        fail('JOURNAL_INVALID');
      const lines = journal.slice(0,-1).split('\n');
      const original = lines.slice(0,3).join('\n') + '\n';
      if (sha256(original) !== journalSha256 || (!replay && lines.length > 5)) fail('JOURNAL_MOVED');
      let previous, timestamp;
      try {
        previous = JSON.parse(lines[2]);
        timestamp = lines.length === 3 ? new Date().toISOString() : JSON.parse(lines[3]).timestamp;
      } catch { fail('JOURNAL_INVALID'); }
      const { state, next, completed, events } = deriveManualWorktreeParking(missionId,
        replay ? retained.originalStateBytes : stateBytes, stateSha256, journalSha256, timestamp, fail);
      const meta = state.storeMetadata;
      if (previous.missionId !== missionId || previous.eventId !== meta.lastEventId
          || previous.eventType !== 'MISSION_PARKED_FOR_REPAIR'
          || previous.timestamp !== state.continuity.parkedAt
          || !meta.processedEventIds.includes(previous.eventId)) fail('HISTORY_INVALID');

      const suffix = events.map(e => JSON.stringify(e) + '\n');
      const expected = original + suffix.join('');
      if (replay && lines.length > 5) {
        if (!journal.startsWith(expected)) fail('JOURNAL_CONFLICT');
        verifyParkingSuccessor(completed, lines, current, fail);
        const snapshot = await convergeParkingSnapshot(current, paths, snapshotRoot, journal, fail);
        return {ok:true, missionId, revision:current.revision, eventId:current.storeMetadata.lastEventId,
          attemptId:retained.attemptId, projectionOnly:true, projectionRecovered:snapshot.published, snapshot};
      }
      if (journal !== original + suffix.slice(0,lines.length - 3).join('')) fail('JOURNAL_CONFLICT');
      if (replay) {
        if (journal !== expected || (!isDeepStrictEqual(current,next)
            && !isDeepStrictEqual(current,completed))) fail('COMMITTED_STATE_INVALID');
      } else {
        // Fresh lifecycle changes require a retained execution observation,
        // not a worker heartbeat or a caller's idle boolean. The adapter owns
        // that observation and the additional lease/history admission reads.
        if (typeof withMigrationObservation !== 'function' || typeof assertIdle !== 'function')
          fail('CUSTODY_REQUIRED');
        let observed = false;
        await withMigrationObservation(async () => {
          if (observed) fail('MIGRATION_OBSERVATION_REUSED');
          observed = true;
          if (await assertIdle(state) !== true) fail('CUSTODY_UNPROVEN');
          if (await readFile(paths.statePath,'utf8') !== stateBytes
              || await readFile(paths.eventPath,'utf8') !== journal) fail('COMMIT_MOVED');
          // A failed sync may leave a complete suffix readable by the next
          // process. Confirm durability again before freeing capacity.
          const file = await open(paths.eventPath,'a');
          try {
            if (journal !== expected) await file.writeFile(expected.slice(journal.length));
            await file.sync();
          } finally { await file.close(); }
          if (await assertIdle(state) !== true
              || await readFile(paths.eventPath,'utf8') !== expected
              || await readFile(paths.statePath,'utf8') !== stateBytes) fail('COMMIT_MOVED');
          await writeMissionJsonAtomically(paths.statePath,next,{ durable:true });
          current = next;
        }, Object.freeze({ branch:state.git?.branch, worktreePath:state.git?.worktreePath }));
        if (!observed || current !== next) fail('MIGRATION_OBSERVATION_UNPROVEN');
      }
      // Verified committed state/journal owns its current projection. Recovery
      // must not replay migration admission or require a new global idle claim.
      const snapshot = await convergeParkingSnapshot(current, paths, snapshotRoot, expected, fail);
      if (current.storeMetadata.manualWorktreeParkingV1.projectionPending)
        await writeMissionJsonAtomically(paths.statePath,completed,{durable:true});
      if (!isDeepStrictEqual(JSON.parse(await readFile(paths.statePath,'utf8')),completed)
          || await readFile(paths.eventPath,'utf8') !== expected
          || !await missionSnapshotMatches(completed, snapshotRoot))
        fail('READBACK_FAILED');
      return { ok:true, missionId, revision:completed.revision, eventId:events[1].eventId,
        attemptId:completed.storeMetadata.manualWorktreeParkingV1.attemptId,
        projectionRecovered:replay, snapshot };
    });
  } finally { await releaseLock(handle,paths.lockPath); }
}
