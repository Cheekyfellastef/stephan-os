import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { copyFile, link, lstat, mkdir, open, readFile, realpath, rename, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createAttendedSlotAdmissionVerifier } from './windows/starfield2vr-attended-slot-admission.mjs';
import { readAttendedAttemptMarker, reserveAttendedAttemptMarker } from './windows/starfield2vr-attended-attempt-marker.mjs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { STARFIELD2VR_REPOSITORY, inspectStarfield2VrNativeQualification, starfield2VrQualificationBlockers } from '../shared/agents/starfieldVrLaunchPolicy.mjs';
import {
  STARFIELD2VR_TITLE_SCREEN_HOST_BINDING_RECEIPT_PATH,
  STARFIELD2VR_TITLE_SCREEN_SCOPE,
  sha256Canonical,
  validateStarfield2VrTitleScreenSlotAdmission,
} from '../shared/agents/starfield2VrTitleScreenAdmissionV1.mjs';

export const STARFIELD_VR_PROVIDER_CACHE_SCHEMA = 'stephanos.starfield-vr-provider-cache.v1';
export const STARFIELD_VR_PROVIDER_SLOT_RECEIPT_SCHEMA = 'stephanos.starfield-vr-provider-slot-receipt.v1';
export const STARFIELD_VR_PROVIDER_SLOT_READY = 'STARFIELD_VR_PROVIDER_SLOT_READY';
export const STARFIELD_VR_PROVIDER_SLOT_DRY_RUN = 'STARFIELD_VR_PROVIDER_SLOT_DRY_RUN';
export const STARFIELD_VR_PROVIDER_SLOT_RECOVERED = 'STARFIELD_VR_PROVIDER_SLOT_RECOVERED';
export const STARFIELD_VR_PROVIDER_SLOT_RESTORED = 'STARFIELD_VR_PROVIDER_SLOT_RESTORED';

const ALLOWED_PROVIDERS = new Set(['vorpx', 'mutar-openxr', 'starfield2vr']);
const ROLE_TARGETS = Object.freeze({
  'injection-proxy': 'dxgi.dll',
  'openxr-loader': 'openxr_loader.dll',
});
const SHA256 = /^[a-f0-9]{64}$/i;
const TRANSACTION_SCHEMA = 'stephanos.starfield-vr-provider-slot-transaction.v1';
const TRANSACTION_ID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const MAX_JSON_BYTES = 1024 * 1024;
const MAX_FILE_BYTES = 512 * 1024 * 1024;
const ROLES = Object.freeze(Object.keys(ROLE_TARGETS));
const PENDING = new Set(['PREPARED', 'RESTORING']);
const ATTENDED_SCOPE = 'starfield2vr-attended-playtest-v1';
const ATTENDED = Symbol('protected-attended-writer');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const gameContextDigest = manifest => digest(JSON.stringify([manifest.schemaVersion, manifest.gameRoot,
  manifest.gameExecutablePath, manifest.gameExecutableSha256, manifest.liveSlotPath]));

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function normalized(value) {
  const resolved = path.resolve(value);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function inside(root, candidate) {
  const base = normalized(root);
  const child = normalized(candidate);
  return child === base || child.startsWith(base + path.sep);
}

async function exists(filePath) {
  try {
    await lstat(filePath);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

export async function sha256File(filePath) {
  await assertNoLinks(filePath);
  const before = await lstat(filePath);
  requireCondition(before.isFile() && before.size <= MAX_FILE_BYTES, 'provider-file-size-or-type-invalid');
  const handle = await open(filePath, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
  try {
    const opened = await handle.stat();
    requireCondition(opened.isFile() && opened.dev === before.dev && opened.ino === before.ino, 'provider-file-changed');
    const bytes = await handle.readFile();
    const after = await handle.stat();
    requireCondition(bytes.length <= MAX_FILE_BYTES && after.size === bytes.length
      && opened.size === after.size && opened.mtimeMs === after.mtimeMs, 'provider-file-changed');
    return digest(bytes);
  } finally { await handle.close(); }
}

function requireCondition(condition, message) {
  if (!condition) throw new Error(message);
}

async function readJson(filePath) {
  await assertNoLinks(filePath);
  const info = await lstat(filePath);
  requireCondition(info.isFile() && info.size <= MAX_JSON_BYTES, 'provider-json-size-or-type-invalid');
  return JSON.parse(await readFile(filePath, 'utf8'));
}

async function assertNoLinks(filePath, { missing = false } = {}) {
  const absolute = path.resolve(filePath);
  const root = path.parse(absolute).root;
  let cursor = root;
  for (const part of path.relative(root, absolute).split(path.sep).filter(Boolean)) {
    cursor = path.join(cursor, part);
    try { requireCondition(!(await lstat(cursor)).isSymbolicLink(), 'provider-slot-reparse-path-blocked'); }
    catch (error) { if (missing && error.code === 'ENOENT') return; throw error; }
  }
}

async function gameRootIdentity(gameRoot) {
  await assertNoLinks(gameRoot);
  const info = await lstat(gameRoot, { bigint: true });
  requireCondition(info.isDirectory(), 'provider-slot-game-root-not-directory');
  const canonical = normalized(await realpath(gameRoot));
  // Windows short and long names can identify the same non-reparse directory.
  // Bind the resolved path and file identity, not the caller's path spelling.
  return info.dev + ':' + info.ino + ':' + canonical;
}

async function assertGameRootOwned(plan) {
  requireCondition(await gameRootIdentity(plan.gameRoot) === plan.gameRootIdentity,
    'provider-slot-game-root-concurrent-change');
}

async function syncDirectory(directory) {
  // Node cannot open a Windows directory for FlushFileBuffers. File contents
  // are synced on both platforms; Windows power-loss durability needs native
  // proof and is not inferred from the process-death tests.
  if (process.platform === 'win32') return;
  const handle = await open(directory, constants.O_RDONLY);
  try { await handle.sync(); } finally { await handle.close(); }
}

async function syncFile(filePath) {
  const handle = await open(filePath, constants.O_RDWR | (constants.O_NOFOLLOW || 0));
  try { await handle.sync(); } finally { await handle.close(); }
}

async function writeJson(filePath, value, { expectedRaw } = {}) {
  const serialized = JSON.stringify(value, null, 2) + '\n';
  requireCondition(Buffer.byteLength(serialized) <= MAX_JSON_BYTES, 'provider-json-size-or-type-invalid');
  await assertNoLinks(filePath, { missing: true });
  await mkdir(path.dirname(filePath), { recursive: true });
  await assertNoLinks(filePath, { missing: true });
  const temporary = filePath + '.slot-' + randomUUID() + '.tmp';
  const handle = await open(temporary, 'wx', 0o600);
  try { await handle.writeFile(serialized, 'utf8'); await handle.sync(); }
  finally { await handle.close(); }
  try {
    if (expectedRaw !== undefined) {
      const current = await exists(filePath) ? await readFile(filePath, 'utf8') : null;
      requireCondition(current === expectedRaw, 'provider-slot-receipt-concurrent-change');
    }
    await assertNoLinks(filePath, { missing: true });
    await rename(temporary, filePath);
    await syncDirectory(path.dirname(filePath));
  } finally { await rm(temporary, { force: true }); }
  return serialized;
}

async function providerSlotContext({ manifestPath, provider, titleScreenOnly = false, admissionPath = '', rollbackTransactionId = '', [ATTENDED]: attended }) {
  requireCondition(!attended || (provider === 'starfield2vr' && !titleScreenOnly && !admissionPath), 'attended-slot-scope-conflict');
  requireCondition(ALLOWED_PROVIDERS.has(provider), 'provider-not-allowlisted');
  const manifest = await readJson(manifestPath);
  requireCondition(manifest?.schemaVersion === STARFIELD_VR_PROVIDER_CACHE_SCHEMA, 'provider-cache-schema-invalid');

  const workspaceVrRoot = path.dirname(path.resolve(manifestPath));
  const providerRoot = path.join(workspaceVrRoot, 'providers');
  requireCondition(['gameRoot', 'liveSlotPath', 'gameExecutablePath'].every(key =>
    text(manifest[key]) && path.isAbsolute(manifest[key])), 'provider-game-path-invalid');
  const gameRoot = path.resolve(text(manifest.gameRoot));
  const liveSlotPath = path.resolve(text(manifest.liveSlotPath));
  const gameExecutablePath = path.resolve(text(manifest.gameExecutablePath));
  const gameExecutableSha256 = text(manifest.gameExecutableSha256).toLowerCase();
  requireCondition(normalized(gameExecutablePath) === normalized(path.join(gameRoot, 'Starfield.exe')), 'game-executable-path-not-fixed');
  requireCondition(SHA256.test(gameExecutableSha256), 'game-executable-hash-invalid');
  requireCondition(await exists(gameExecutablePath), 'game-executable-missing');
  requireCondition(await sha256File(gameExecutablePath) === gameExecutableSha256, 'game-executable-hash-mismatch');
  requireCondition(normalized(liveSlotPath) === normalized(path.join(gameRoot, 'dxgi.dll')), 'live-slot-path-not-fixed');
  const rootIdentity = await gameRootIdentity(gameRoot);
  await assertNoLinks(providerRoot);

  let titleAdmission = null;
  let titleAdmissionPath = '';
  let titleAdmissionSha256 = '';
  let hostBindingReceiptPath = '';
  let hostBindingReceiptSha256 = '';
  if (titleScreenOnly) {
    titleAdmissionPath = path.resolve(text(admissionPath) || path.join(workspaceVrRoot,
      'starfield2vr-title-screen-admission.json'));
    requireCondition(normalized(titleAdmissionPath) === normalized(path.join(workspaceVrRoot,
      'starfield2vr-title-screen-admission.json')), 'title-screen-admission-path-not-fixed');
    titleAdmission = await readJson(titleAdmissionPath);
    // Fresh admission gates new mutations, not reversal of an existing exact
    // journal. A restorative invocation still binds the original admission
    // and host-binding bytes, game/executable, transaction and image hashes.
    if (!rollbackTransactionId) {
      const admissionResult = validateStarfield2VrTitleScreenSlotAdmission({
        admission: titleAdmission, manifest,
      });
      requireCondition(admissionResult.ok === true,
        admissionResult.blockers.join(',') || 'title-screen-admission-invalid');
    }
    const adapterSourcePath = path.resolve(path.dirname(fileURLToPath(import.meta.url)),
      'windows', 'starfield2vr-title-screen-adapter.ps1');
    requireCondition(await exists(adapterSourcePath), 'title-screen-adapter-source-missing');
    requireCondition(text(titleAdmission.adapter?.sourcePath)
      === 'scripts/windows/starfield2vr-title-screen-adapter.ps1',
    'title-screen-adapter-source-path-invalid');
    requireCondition(text(titleAdmission.adapter?.sourceSha256).toLowerCase()
      === await sha256File(adapterSourcePath), 'title-screen-adapter-source-digest-mismatch');
    hostBindingReceiptPath = path.resolve(workspaceVrRoot, STARFIELD2VR_TITLE_SCREEN_HOST_BINDING_RECEIPT_PATH);
    requireCondition(normalized(hostBindingReceiptPath) === normalized(path.join(workspaceVrRoot,
      STARFIELD2VR_TITLE_SCREEN_HOST_BINDING_RECEIPT_PATH)), 'title-screen-host-binding-path-not-fixed');
    const hostBindingReceipt = await readJson(hostBindingReceiptPath);
    requireCondition(sha256Canonical(hostBindingReceipt)
      === sha256Canonical(titleAdmission.hostBinding), 'title-screen-host-binding-receipt-mismatch');
    const { receiptSha256, ...hostBindingPayload } = hostBindingReceipt;
    requireCondition(text(receiptSha256).toLowerCase() === sha256Canonical(hostBindingPayload),
      'title-screen-host-binding-receipt-digest-mismatch');
    hostBindingReceiptSha256 = await sha256File(hostBindingReceiptPath);
    titleAdmissionSha256 = await sha256File(titleAdmissionPath);
  }

  // Recovery depends on the bound game and preserved old images, not on the
  // health or continued existence of the candidate that is being reversed.
  if (provider === 'starfield2vr' && !titleScreenOnly && !attended) {
    const native = inspectStarfield2VrNativeQualification();
    requireCondition(native.ok === true, native.blocker);
  }
  return { manifest, context: Object.freeze({ manifestPath: path.resolve(manifestPath),
    workspaceVrRoot, providerRoot, gameRoot, gameRootIdentity: rootIdentity,
    gameExecutablePath, gameExecutableSha256,
    gameContextSha256: gameContextDigest(manifest),
    liveSlotPath, provider, providerVersion: text(manifest.providers?.[provider]?.version),
    providerStatus: text(manifest.providers?.[provider]?.status),
    titleScreenOnly: Boolean(titleScreenOnly), titleAdmission, titleAdmissionPath,
    titleAdmissionSha256, hostBindingReceiptPath, hostBindingReceiptSha256, rollbackTransactionId, [ATTENDED]: attended }) };
}

export async function buildProviderSlotPlan(options) {
  const { manifest, context } = await providerSlotContext(options);
  const { provider, providerRoot, gameRoot, gameExecutableSha256, titleScreenOnly } = context;
  const providerSpec = manifest?.providers?.[provider];
  requireCondition(providerSpec && typeof providerSpec === 'object', 'provider-not-in-cache');
  requireCondition(Array.isArray(providerSpec.files) && providerSpec.files.length > 0, 'provider-cache-files-missing');
  if (provider === 'starfield2vr') {
    requireCondition(providerSpec.status === 'verified-source', 'starfield2vr-provider-not-qualified');
    requireCondition(providerSpec.repository === STARFIELD2VR_REPOSITORY, 'starfield2vr-repository-mismatch');
    if (titleScreenOnly) {
      const titleAdmission = validateStarfield2VrTitleScreenSlotAdmission({
        admission: context.titleAdmission, manifest,
      });
      requireCondition(titleAdmission.ok === true,
        titleAdmission.blockers.join(',') || 'title-screen-admission-invalid');
    } else if (!context[ATTENDED]) {
      const qualificationBlockers = starfield2VrQualificationBlockers({
        version: providerSpec.version,
        candidateDigest: providerSpec.candidateDigest,
        files: providerSpec.files,
        gameExecutableSha256,
        gameVersion: manifest.gameVersion,
        distribution: manifest.distribution,
        qualification: providerSpec.qualification,
      });
      requireCondition(qualificationBlockers.length === 0, qualificationBlockers.join(','));
      const nativeQualification = inspectStarfield2VrNativeQualification();
      requireCondition(nativeQualification.ok === true, nativeQualification.blocker);
    }
  }

  const seenRoles = new Set();
  const entries = [];
  for (const file of providerSpec.files) {
    const role = text(file?.role);
    const targetName = ROLE_TARGETS[role];
    requireCondition(Boolean(targetName), 'provider-file-role-not-allowlisted:' + role);
    requireCondition(!seenRoles.has(role), 'provider-file-role-duplicate:' + role);
    seenRoles.add(role);

    const sourcePath = path.resolve(text(file?.path));
    const expectedHash = text(file?.sha256).toLowerCase();
    requireCondition(inside(providerRoot, sourcePath), 'provider-source-outside-cache:' + role);
    requireCondition(SHA256.test(expectedHash), 'provider-source-hash-invalid:' + role);
    requireCondition(await exists(sourcePath), 'provider-source-missing:' + role);

    const sourceHash = await sha256File(sourcePath);
    requireCondition(sourceHash === expectedHash, 'provider-source-hash-mismatch:' + role);

    const targetPath = path.join(gameRoot, targetName);
    const targetHash = await exists(targetPath) ? await sha256File(targetPath) : '';
    entries.push(Object.freeze({
      role,
      sourcePath,
      targetPath,
      expectedHash,
      sourceHash,
      currentHash: targetHash,
      needsChange: targetHash !== expectedHash,
    }));
  }

  requireCondition(seenRoles.has('injection-proxy'), 'provider-injection-proxy-missing');
  if (provider === 'vorpx') {
    requireCondition(seenRoles.size === 1, 'vorpx-provider-files-not-closed');
  }
  if (provider === 'mutar-openxr' || provider === 'starfield2vr') {
    const prefix = provider === 'starfield2vr' ? 'starfield2vr' : 'mutar';
    requireCondition(seenRoles.has('openxr-loader'), prefix + '-openxr-loader-missing');
    requireCondition(seenRoles.size === 2, prefix + '-provider-files-not-closed');
  }

  return Object.freeze({
    ...context,
    providerPackageSha256: text(providerSpec.candidateDigest),
    manifestAuthoritySha256: digest(JSON.stringify({ gameRoot: manifest.gameRoot,
      gameExecutablePath: manifest.gameExecutablePath, gameExecutableSha256: manifest.gameExecutableSha256,
      liveSlotPath: manifest.liveSlotPath, provider: providerSpec })),
    entries: Object.freeze(entries),
  });
}

function currentReceiptPath(plan) {
  return path.join(plan.workspaceVrRoot, 'starfield-vr-provider-slot-current.json');
}

function receipt(plan, payload) {
  return { schemaVersion: STARFIELD_VR_PROVIDER_SLOT_RECEIPT_SCHEMA,
    writtenAtUtc: new Date().toISOString(), provider: plan.provider,
    providerVersion: plan.providerVersion, manifestPath: plan.manifestPath,
    gameRoot: plan.gameRoot, gameExecutablePath: plan.gameExecutablePath,
    gameExecutableSha256: plan.gameExecutableSha256,
    scope: plan[ATTENDED] ? ATTENDED_SCOPE : plan.titleScreenOnly ? STARFIELD2VR_TITLE_SCREEN_SCOPE : 'provider-slot',
    titleAdmissionSha256: plan.titleAdmissionSha256 || null,
    hostBindingReceiptSha256: plan.hostBindingReceiptSha256 || null, ...payload };
}

async function archiveReceipt(plan, value) {
  const destination = path.join(plan.workspaceVrRoot, 'provider-slot-receipts',
    'starfield-vr-provider-slot-' + randomUUID() + '.json');
  await writeJson(destination, value);
  return destination;
}

async function writeCurrent(plan, payload, current) {
  const value = receipt(plan, payload);
  const raw = await writeJson(currentReceiptPath(plan), value, { expectedRaw: current.raw });
  try { await archiveReceipt(plan, value); } catch { /* The atomic current receipt remains canonical. */ }
  return { value, raw };
}

function transactionPaths(plan, transaction, row) {
  const target = path.join(plan.gameRoot, ROLE_TARGETS[row.role]);
  return { target, backup: target + '.stephanos-backup',
    next: target + '.stephanos-next-' + transaction.id,
    restore: target + '.stephanos-restore-' + transaction.id,
    preserved: row.beforeSha256 === null ? null : path.join(plan.providerRoot,
      transaction.provider, 'slot-backups', row.beforeSha256 + '.dll') };
}

function validateTransaction(plan, value) {
  const transaction = value?.transaction;
  requireCondition(value?.schemaVersion === STARFIELD_VR_PROVIDER_SLOT_RECEIPT_SCHEMA
    && normalized(value.manifestPath || '') === normalized(plan.manifestPath)
    && normalized(value.gameRoot || '') === normalized(plan.gameRoot)
    && normalized(value.gameExecutablePath || '') === normalized(plan.gameExecutablePath)
    && value.gameExecutableSha256 === plan.gameExecutableSha256, 'provider-slot-transaction-identity-mismatch');
  requireCondition(transaction && transaction.schemaVersion === TRANSACTION_SCHEMA
    && TRANSACTION_ID.test(transaction.id || '')
    && ['PREPARED', 'COMMITTED', 'RESTORING', 'ROLLED_BACK'].includes(transaction.state)
    && ALLOWED_PROVIDERS.has(transaction.provider)
    && typeof transaction.providerVersion === 'string' && transaction.providerVersion.length <= 128
    && Array.isArray(transaction.files) && transaction.files.length === ROLES.length,
  'provider-slot-transaction-invalid');
  // A serialized journal describes preserved bytes. It cannot grant a new
  // provider qualification or make the unavailable native producer exist.
  if (transaction.provider === 'starfield2vr' || transaction.previous?.provider === 'starfield2vr') {
    if (transaction.scope === ATTENDED_SCOPE) {
      const proof = plan[ATTENDED]?.receipt.payload;
      const bound = proof && ['scope','attemptId','launchToken','admissionSha256','gameSha256','packageSha256',
        'previousReceiptSha256','hostId','userSessionId'].every(key => transaction.attendedIdentity?.[key] === proof[key])
        && transaction.id === proof.transactionId;
      const restored = (!proof || (proof.action === 'apply' && transaction.id !== proof.transactionId)) && transaction.state === 'ROLLED_BACK' && value.applied === true && value.launchAllowed === false
        && transaction.previous?.provider === 'mutar-openxr' && value.restoredProvider === 'mutar-openxr'
        && [STARFIELD_VR_PROVIDER_SLOT_RESTORED, STARFIELD_VR_PROVIDER_SLOT_RECOVERED].includes(value.verdict);
      requireCondition(bound || restored, 'provider-slot-attended-admission-mismatch');
    } else if (transaction.scope === STARFIELD2VR_TITLE_SCREEN_SCOPE) {
      const boundTitleAttempt = plan.titleScreenOnly === true
        && transaction.titleAdmissionSha256 === plan.titleAdmissionSha256
        && transaction.hostBindingReceiptSha256 === plan.hostBindingReceiptSha256
      && transaction.previousReceiptSha256 === plan.titleAdmission?.rollback?.slot?.previousReceiptSha256
        && transaction.attemptId === plan.titleAdmission?.attemptId
        && (!plan.rollbackTransactionId || transaction.id === plan.rollbackTransactionId);
      // A sibling provider can read a completed restoration, not adopt the
      // title admission or open a new transaction under title custody.
      const restoredTerminal = !plan.titleScreenOnly && transaction.provider === 'starfield2vr'
        && transaction.state === 'ROLLED_BACK' && value.applied === true && value.launchAllowed === false
        && [STARFIELD_VR_PROVIDER_SLOT_RESTORED, STARFIELD_VR_PROVIDER_SLOT_RECOVERED].includes(value.verdict);
      requireCondition(boundTitleAttempt || restoredTerminal, 'provider-slot-title-admission-mismatch');
    } else {
      const native = inspectStarfield2VrNativeQualification();
      requireCondition(native.ok === true, native.blocker);
    }
  }
  for (const [index, row] of transaction.files.entries()) {
    requireCondition(row && row.role === ROLES[index]
      && [row.beforeSha256, row.afterSha256].every(hash => hash === null || /^[a-f0-9]{64}$/.test(hash)),
    'provider-slot-transaction-file-estate-invalid');
  }
  requireCondition(SHA256.test(transaction.files[0].afterSha256 || ''), 'provider-slot-transaction-file-estate-invalid');
  if (transaction.previous !== null) {
    requireCondition(transaction.previous && ALLOWED_PROVIDERS.has(transaction.previous.provider)
      && typeof transaction.previous.version === 'string' && transaction.previous.version.length <= 128,
    'provider-slot-previous-identity-invalid');
  }
  return transaction;
}

async function readCurrent(plan) {
  const filePath = currentReceiptPath(plan);
  if (!(await exists(filePath))) return { value: null, raw: null };
  await assertNoLinks(filePath);
  const info = await lstat(filePath);
  requireCondition(info.isFile() && info.size <= MAX_JSON_BYTES, 'provider-slot-receipt-size-or-type-invalid');
  const raw = await readFile(filePath, 'utf8');
  requireCondition(Buffer.byteLength(raw) <= MAX_JSON_BYTES, 'provider-slot-receipt-size-or-type-invalid');
  const value = JSON.parse(raw);
  requireCondition(value?.schemaVersion === STARFIELD_VR_PROVIDER_SLOT_RECEIPT_SCHEMA, 'provider-slot-receipt-invalid');
  if (value.transaction) {
    const transaction = validateTransaction(plan, value);
    if ((!plan.titleScreenOnly && transaction.scope === STARFIELD2VR_TITLE_SCREEN_SCOPE) ||
        (transaction.scope === ATTENDED_SCOPE && (!plan[ATTENDED] ||
          (plan[ATTENDED].receipt.payload.action === 'apply' && transaction.id !== plan[ATTENDED].receipt.payload.transactionId)))) {
      // A serialized success is not a release: prove every actual prior byte
      // before a sibling launch or an unrelated cleanup can get past this read.
      await verifyLive(plan, transaction, 'beforeSha256');
    }
  }
  return { value, raw };
}

async function optionalHash(filePath) {
  return await exists(filePath) ? sha256File(filePath) : null;
}

export async function withProviderSlotLock(gameRoot, operation) {
  await assertNoLinks(gameRoot);
  requireCondition(['linux', 'win32'].includes(process.platform), 'provider-slot-lock-platform-unsupported');
  // One data-free OS-lifetime mutex per actual game slot, including callers
  // using different manifests. Process death releases it without stale lock files.
  const identity = 'Stephanos.StarfieldVrSlot-' + digest(normalized(await realpath(gameRoot))).slice(0, 40);
  const address = process.platform === 'win32' ? '\\\\.\\pipe\\' + identity : '\0' + identity;
  const owner = createServer(socket => socket.destroy());
  owner.maxConnections = 1;
  await new Promise((resolve, reject) => {
    owner.once('error', error => reject(error.code === 'EADDRINUSE' ? new Error('provider-slot-busy') : error));
    owner.listen({ path: address, exclusive: true }, resolve);
  });
  try { return await operation(); }
  finally { await new Promise(resolve => owner.close(resolve)); }
}

async function lockedOperation(options, adapters, operation) {
  const { context: initial } = await providerSlotContext(options);
  const lockOperation = adapters?.lockOperation || withProviderSlotLock;
  const checkpoint = adapters?.checkpoint || (async () => {});
  return lockOperation(initial.gameRoot, async () => {
    const { context: plan } = await providerSlotContext(options);
    requireCondition(normalized(plan.gameRoot) === normalized(initial.gameRoot)
      && plan.gameRootIdentity === initial.gameRootIdentity, 'provider-slot-lock-identity-changed');
    return operation(plan, await readCurrent(plan), checkpoint);
  });
}

async function assertCurrentOwned(plan, current) {
  await assertGameRootOwned(plan);
  const observed = await readCurrent(plan);
  requireCondition(observed.raw === current.raw, 'provider-slot-receipt-concurrent-change');
  requireCondition(gameContextDigest(await readJson(plan.manifestPath)) === plan.gameContextSha256,
    'provider-slot-game-context-concurrent-change');
  requireCondition(await sha256File(plan.gameExecutablePath) === plan.gameExecutableSha256,
    'game-executable-hash-mismatch');
  await assertGameRootOwned(plan);
}

async function assertManifestUnchanged(plan) {
  const current = await buildProviderSlotPlan({ manifestPath: plan.manifestPath, provider: plan.provider,
    titleScreenOnly: plan.titleScreenOnly, admissionPath: plan.titleAdmissionPath, [ATTENDED]: plan[ATTENDED] });
  requireCondition(current.gameRootIdentity === plan.gameRootIdentity,
    'provider-slot-game-root-concurrent-change');
  requireCondition(current.manifestAuthoritySha256 === plan.manifestAuthoritySha256,
    'provider-slot-manifest-concurrent-change');
}

async function copyPreserved(source, destination, expected) {
  await assertNoLinks(destination, { missing: true });
  await mkdir(path.dirname(destination), { recursive: true });
  await assertNoLinks(destination, { missing: true });
  try { await copyFile(source, destination, constants.COPYFILE_EXCL); }
  catch (error) { if (error.code !== 'EEXIST') throw error; }
  requireCondition(await sha256File(destination) === expected, 'provider-slot-preserved-hash-mismatch');
  await syncFile(destination);
  await syncDirectory(path.dirname(destination));
}

async function liveSlotBaseline(plan) {
  return Promise.all(ROLES.map(async role => ({ role,
    beforeSha256: await optionalHash(path.join(plan.gameRoot, ROLE_TARGETS[role])) })));
}

// An existing authoritative receipt defines the old estate. An external writer
// cannot cause these bytes to be captured as the new transaction's rollback.
function assertManagedSlotBaseline(plan, current, live) {
  const receipt = current.value;
  if (!receipt) return; // Existing explicit first-admission route is unchanged.
  requireCondition(normalized(receipt.manifestPath || '') === normalized(plan.manifestPath)
    && normalized(receipt.gameRoot || '') === normalized(plan.gameRoot)
    && normalized(receipt.gameExecutablePath || '') === normalized(plan.gameExecutablePath)
    && receipt.gameExecutableSha256 === plan.gameExecutableSha256, 'provider-slot-managed-baseline-identity-mismatch');
  const prior = receipt.transaction;
  const known = new Map();
  if (prior) {
    requireCondition(['COMMITTED', 'ROLLED_BACK'].includes(prior.state), 'provider-slot-recovery-required');
    const side = prior.state === 'COMMITTED' ? 'afterSha256' : 'beforeSha256';
    for (const row of prior.files) known.set(row.role, row[side]);
  } else {
    requireCondition(receipt.verdict === STARFIELD_VR_PROVIDER_SLOT_READY
      && receipt.applied === true && Array.isArray(receipt.files), 'provider-slot-managed-baseline-unproven');
    for (const row of receipt.files) {
      const hash = row && Object.hasOwn(row, 'sha256') ? row.sha256 : row?.expectedHash;
      requireCondition(ROLES.includes(row?.role) && !known.has(row.role)
        && (hash === null || /^[a-f0-9]{64}$/.test(hash || '')), 'provider-slot-managed-baseline-unproven');
      known.set(row.role, hash);
    }
    requireCondition(/^[a-f0-9]{64}$/.test(known.get('injection-proxy') || ''), 'provider-slot-managed-baseline-unproven');
  }
  for (const row of live) {
    requireCondition(known.has(row.role) || row.beforeSha256 === null,
      'provider-slot-managed-baseline-unproven:' + row.role);
    requireCondition(!known.has(row.role) || row.beforeSha256 === known.get(row.role),
      'provider-slot-managed-baseline-mismatch:' + row.role);
  }
}
// Fixed attended host readback; a current receipt never grants launch authority.
export async function readAttendedMutarSlot({ manifestPath, expectedReceiptSha256, expectedTransactionId } = {}) {
  requireCondition(SHA256.test(expectedReceiptSha256 || '') &&
    (!expectedTransactionId || TRANSACTION_ID.test(expectedTransactionId)), 'attended-slot-exact-binding-required');
  return lockedOperation({ manifestPath, provider: 'mutar-openxr' }, {}, async (plan, current) => {
    requireCondition(current.raw && digest(current.raw) === expectedReceiptSha256, 'attended-slot-receipt-mismatch');
    const value = current.value;
    const tx = value.transaction;
    const provider = tx?.state === 'ROLLED_BACK' ? tx.previous?.provider : value.provider;
    requireCondition(provider === 'mutar-openxr' && value.applied === true, 'attended-mutar-receipt-not-applied');
    if (expectedTransactionId) requireCondition(tx?.state === 'ROLLED_BACK' && tx.id === expectedTransactionId &&
      value.launchAllowed === false, 'attended-slot-terminal-restoration-unproven');
    await assertCurrentOwned(plan, current);
    const live = await liveSlotBaseline(plan);
    assertManagedSlotBaseline(plan, current, live);
    requireCondition(live.every(row => SHA256.test(row.beforeSha256 || '')), 'attended-mutar-files-unproven');
    await assertCurrentOwned(plan, current);
    return Object.freeze({ provider, previousReceiptSha256: expectedReceiptSha256,
      gameSha256: plan.gameExecutableSha256, transactionId: tx?.id ?? null, state: tx?.state ?? null,
      files: Object.freeze(live.map(row => Object.freeze({ role: row.role, sha256: row.beforeSha256 }))) });
  });
}

async function capturedTransaction(plan, current) {
  await assertCurrentOwned(plan, current);
  const live = await liveSlotBaseline(plan);
  assertManagedSlotBaseline(plan, current, live);
  const files = live.map(row => ({ ...row,
    afterSha256: plan.entries.find(item => item.role === row.role)?.expectedHash || row.beforeSha256 }));
  const previous = current.value?.transaction?.state === 'ROLLED_BACK'
    ? current.value.transaction.previous
    : current.value?.verdict === STARFIELD_VR_PROVIDER_SLOT_READY
    && ALLOWED_PROVIDERS.has(current.value.provider)
    && Array.isArray(current.value.files) && current.value.files.length > 0
    && current.value.files.every(file => files.find(row => row.role === file.role)?.beforeSha256
      === (file.sha256 || file.expectedHash))
    ? { provider: current.value.provider, version: text(current.value.providerVersion) } : null;
  if (plan.titleScreenOnly) requireCondition(previous && ['mutar-openxr', 'vorpx'].includes(previous.provider),
    'title-screen-previous-provider-unproven');
  const attended = plan[ATTENDED];
  if (attended) requireCondition(previous?.provider === 'mutar-openxr', 'attended-slot-prior-mutar-unproven');
  const transaction = { schemaVersion: TRANSACTION_SCHEMA, id: attended?.receipt.payload.transactionId ?? randomUUID(), state: 'PREPARED',
    provider: plan.provider, providerVersion: plan.providerVersion, previous, files,
    scope: plan[ATTENDED] ? ATTENDED_SCOPE : plan.titleScreenOnly ? STARFIELD2VR_TITLE_SCREEN_SCOPE : 'provider-slot',
    titleAdmissionSha256: plan.titleAdmissionSha256 || null,
    hostBindingReceiptSha256: plan.hostBindingReceiptSha256 || null,
    previousReceiptSha256: plan.titleScreenOnly ? plan.titleAdmission?.rollback?.slot?.previousReceiptSha256 : null,
    attemptId: attended?.receipt.payload.attemptId ?? (plan.titleScreenOnly ? plan.titleAdmission?.attemptId || null : null),
    ...(attended ? { attendedIdentity: Object.fromEntries(['scope','attemptId','launchToken','admissionSha256','gameSha256',
      'packageSha256','previousReceiptSha256','hostId','userSessionId'].map(k => [k, attended.receipt.payload[k]])) } : {}) };
  for (const row of files) {
    await assertCurrentOwned(plan, current);
    const paths = transactionPaths(plan, transaction, row);
    requireCondition(!(await exists(paths.backup)), 'provider-slot-stale-backup:' + row.role);
    if (row.beforeSha256 !== null) await copyPreserved(paths.target, paths.preserved, row.beforeSha256);
  }
  return transaction;
}

async function verifyLive(plan, transaction, side) {
  for (const row of transaction.files) {
    requireCondition(await optionalHash(transactionPaths(plan, transaction, row).target) === row[side],
      'provider-slot-live-hash-mismatch:' + row.role);
  }
}

function transactionFiles(plan, transaction, side) {
  return transaction.files.map(row => ({ role: row.role,
    targetPath: path.join(plan.gameRoot, ROLE_TARGETS[row.role]),
    sha256: row[side], expectedHash: row[side] }));
}

async function removeOwnedFile(filePath, expected, beforeEffect = async () => {}) {
  await beforeEffect();
  if (!(await exists(filePath))) return;
  requireCondition(expected !== null && await sha256File(filePath) === expected, 'provider-slot-cleanup-hash-mismatch');
  await beforeEffect();
  await assertNoLinks(filePath);
  await rm(filePath);
  await syncDirectory(path.dirname(filePath));
}

async function publishOwnedImage(plan, current, source, target, expected, checkpoint, phase) {
  await assertCurrentOwned(plan, current);
  requireCondition(await sha256File(source) === expected, 'provider-slot-staged-image-changed');
  requireCondition(!(await exists(target)), 'provider-slot-target-already-present');
  await checkpoint(phase);
  await assertCurrentOwned(plan, current);
  requireCondition(await sha256File(source) === expected, 'provider-slot-staged-image-changed');
  await assertGameRootOwned(plan);
  // Both paths are in the same bound game directory. Hard-link publication is
  // atomic and refuses an occupied destination; rename would overwrite a file
  // created after the absence check. Keep the staging name for restart recovery.
  // These path APIs do not claim resistance to a hostile ancestor swap during
  // the syscall; every admitted boundary rechecks the captured directory.
  try { await link(source, target); }
  catch (error) {
    if (error.code === 'EEXIST') throw new Error('provider-slot-target-concurrent-change');
    throw error;
  }
  await assertGameRootOwned(plan);
  await syncDirectory(plan.gameRoot);
  requireCondition(await sha256File(target) === expected, 'provider-slot-published-image-changed');
}

async function cleanupTransaction(plan, transaction, current) {
  // A terminal receipt is not permission to delete the last surviving copy.
  // Verify every retained image before cleaning any same-directory backup.
  for (const row of transaction.files) if (row.beforeSha256 !== null) {
    requireCondition(await optionalHash(transactionPaths(plan, transaction, row).preserved) === row.beforeSha256,
      'provider-slot-preserved-hash-mismatch:' + row.role);
  }
  for (const row of transaction.files) {
    const paths = transactionPaths(plan, transaction, row);
    const beforeEffect = () => assertCurrentOwned(plan, current);
    await removeOwnedFile(paths.backup, row.beforeSha256, beforeEffect);
    await removeOwnedFile(paths.next, row.afterSha256, beforeEffect);
    await removeOwnedFile(paths.restore, row.beforeSha256, beforeEffect);
  }
  // Content-addressed copies stay in the existing provider cache. Never erase
  // the sole previous image merely because the new bytes reached the live slot.
}

async function assertNoStaleBackups(plan) {
  for (const role of ROLES) requireCondition(!(await exists(path.join(plan.gameRoot,
    ROLE_TARGETS[role] + '.stephanos-backup'))), 'provider-slot-stale-backup:' + role);
}

async function restoreTransaction(plan, current, checkpoint, reason, attendedRestore = null) {
  await assertCurrentOwned(plan, current);
  const transaction = validateTransaction(plan, current.value);
  for (const row of transaction.files) {
    const paths = transactionPaths(plan, transaction, row);
    if (row.beforeSha256 !== null) {
      requireCondition(await optionalHash(paths.preserved) === row.beforeSha256,
        'provider-slot-preserved-hash-mismatch:' + row.role);
    }
    const live = await optionalHash(paths.target);
    requireCondition([null, row.beforeSha256, row.afterSha256].includes(live),
      'provider-slot-recovery-live-conflict:' + row.role);
    if (await exists(paths.backup)) requireCondition(await sha256File(paths.backup) === row.beforeSha256,
      'provider-slot-recovery-backup-conflict:' + row.role);
  }
  const recovering = reason !== 'REQUESTED';
  if (transaction.state !== 'RESTORING' && transaction.state !== 'ROLLED_BACK') {
    current = await writeCurrent(plan, { verdict: 'STARFIELD_VR_PROVIDER_SLOT_PENDING', applied: false,
      transaction: { ...transaction, state: 'RESTORING', ...(attendedRestore ? {attendedRestore} : {}) } }, current);
    await checkpoint('restore-prepared');
  }
  for (const row of transaction.files) {
    const paths = transactionPaths(plan, transaction, row);
    requireCondition(await sha256File(plan.gameExecutablePath) === plan.gameExecutableSha256,
      'game-executable-hash-mismatch');
    await assertCurrentOwned(plan, current);
    const observed = await optionalHash(paths.target);
    requireCondition([null, row.beforeSha256, row.afterSha256].includes(observed),
      'provider-slot-recovery-live-conflict:' + row.role);
    if (observed !== row.beforeSha256) {
      if (row.beforeSha256 !== null) {
        await assertCurrentOwned(plan, current);
        await copyPreserved(paths.preserved, paths.restore, row.beforeSha256);
      }
      await checkpoint('restore-staged:' + row.role);
      await assertCurrentOwned(plan, current);
      requireCondition(await optionalHash(paths.target) === observed, 'provider-slot-recovery-concurrent-change');
      if (observed !== null) await removeOwnedFile(paths.target, observed, () => assertCurrentOwned(plan, current));
      await checkpoint('restore-vacated:' + row.role);
      if (row.beforeSha256 !== null) await publishOwnedImage(plan, current, paths.restore,
        paths.target, row.beforeSha256, checkpoint, 'restore-ready:' + row.role);
      else await assertCurrentOwned(plan, current);
      await syncDirectory(plan.gameRoot);
      requireCondition(await optionalHash(paths.target) === row.beforeSha256, 'provider-slot-restore-hash-mismatch');
    }
    await checkpoint('restored:' + row.role);
  }
  requireCondition(await sha256File(plan.gameExecutablePath) === plan.gameExecutableSha256,
    'game-executable-hash-mismatch');
  await verifyLive(plan, transaction, 'beforeSha256');
  const verdict = recovering ? STARFIELD_VR_PROVIDER_SLOT_RECOVERED : STARFIELD_VR_PROVIDER_SLOT_RESTORED;
  current = await writeCurrent(plan, { verdict, applied: true,
    transaction: { ...transaction, state: 'ROLLED_BACK' },
    files: transactionFiles(plan, transaction, 'beforeSha256'),
    restoredProvider: transaction.previous?.provider || '',
    restoredProviderVersion: transaction.previous?.version || '',
    nativeQualificationProven: false, packagePointerRestored: false, launchAllowed: false }, current);
  await checkpoint('restore-committed');
  await cleanupTransaction(plan, transaction, current);
  return { ok: true, verdict, provider: transaction.provider, applied: true,
    recovered: recovering, restoredProvider: transaction.previous?.provider || '',
    restoredProviderVersion: transaction.previous?.version || '', nativeQualificationProven: false,
    packagePointerRestored: false, launchAllowed: false,
    transactionId: transaction.id, receiptPath: currentReceiptPath(plan),
    ...(plan[ATTENDED] ? {state:'ROLLED_BACK', receiptSha256:digest(current.raw)} : {}) };
}

export async function recoverProviderSlot(options, adapters = {}) {
  requireCondition(!options.rollbackTransactionId && !options.expectedTransactionId, 'provider-slot-rollback-selector-invalid');
  return lockedOperation(options, adapters, async (plan, current, checkpoint) => {
    const transaction = current.value?.transaction;
    if (!transaction || !PENDING.has(transaction.state)) {
      if (transaction && options.apply) await cleanupTransaction(plan, transaction, current);
      await assertNoStaleBackups(plan);
      return { ok: true, recovered: false, applied: false, provider: plan.provider,
        verdict: 'STARFIELD_VR_PROVIDER_SLOT_RECOVERY_NOT_REQUIRED' };
    }
    requireCondition(options.apply === true, 'provider-slot-recovery-required');
    return restoreTransaction(plan, current, checkpoint, 'INTERRUPTED');
  });
}

export async function rollbackProviderSlot(options, adapters = {}) {
  requireCondition(!options.rollbackTransactionId, 'provider-slot-rollback-selector-invalid');
  const rollbackTransactionId = text(options.expectedTransactionId);
  if (options.titleScreenOnly || options[ATTENDED]) {
    requireCondition(options.provider === 'starfield2vr' && TRANSACTION_ID.test(rollbackTransactionId),
      'provider-slot-title-rollback-exact-transaction-required');
  } else {
    requireCondition(!rollbackTransactionId, 'provider-slot-rollback-selector-invalid');
  }
  return lockedOperation({ ...options, rollbackTransactionId }, adapters, async (plan, current, checkpoint) => {
    const transaction = current.value?.transaction;
    requireCondition(transaction && transaction.provider === plan.provider
      && ['COMMITTED', 'ROLLED_BACK', 'RESTORING'].includes(transaction.state), 'provider-slot-rollback-unavailable');
    // Rollback reverses only this captured slot transaction. It grants no
    // promotion, save-load proof, game launch, or qualification authority.
    requireCondition(options.apply === true, 'provider-slot-rollback-apply-required');
    const attendedRestore = plan[ATTENDED] ? await verifyAttendedRestoration(plan, current, transaction) : null;
    if (transaction.state === 'COMMITTED') await verifyLive(plan, transaction, 'afterSha256');
    if (transaction.state === 'ROLLED_BACK') await verifyLive(plan, transaction, 'beforeSha256');
    return restoreTransaction(plan, current, checkpoint, 'REQUESTED', attendedRestore);
  });
}

export async function applyProviderSlot(options, adapters = {}) {
  requireCondition(!options.rollbackTransactionId && !options.expectedTransactionId, 'provider-slot-rollback-selector-invalid');
  return lockedOperation(options, adapters, async (initialPlan, initialCurrent, checkpoint) => {
    let plan = initialPlan, current = initialCurrent, recovered = false;
    if (plan[ATTENDED]) {
      requireCondition(options.apply === true && (current.value?.transaction?.scope !== ATTENDED_SCOPE || current.value.transaction.state === 'ROLLED_BACK'),
        'attended-slot-current-transaction-held');
      const exactPlan = await buildProviderSlotPlan(options);
      requireCondition(exactPlan.gameRootIdentity === initialPlan.gameRootIdentity, 'provider-slot-lock-identity-changed');
      await verifyAttendedApplication(exactPlan, current);
    }
    if (current.value?.transaction && PENDING.has(current.value.transaction.state)) {
      requireCondition(options.apply === true, 'provider-slot-recovery-required');
      await restoreTransaction(plan, current, checkpoint, 'INTERRUPTED');
      recovered = true;
      current = await readCurrent(plan);
    }
    if (options.apply) assertManagedSlotBaseline(plan, current, await liveSlotBaseline(plan));
    if (current.value?.transaction && options.apply) await cleanupTransaction(plan, current.value.transaction, current);
    await assertNoStaleBackups(plan);
    plan = await buildProviderSlotPlan(options);
    requireCondition(plan.gameRootIdentity === initialPlan.gameRootIdentity,
      'provider-slot-game-root-concurrent-change');
    if (plan.titleScreenOnly) {
      const prior = current.value?.transaction;
      requireCondition(!(prior
        && prior.scope === STARFIELD2VR_TITLE_SCREEN_SCOPE
        && prior.attemptId === plan.titleAdmission?.attemptId
        && ['COMMITTED', 'RESTORING', 'ROLLED_BACK'].includes(prior.state)),
      'title-screen-attempt-already-used');
      if (options.apply) requireCondition(current.raw !== null &&
        digest(current.raw) === plan.titleAdmission?.rollback?.slot?.previousReceiptSha256,
        'title-screen-previous-receipt-mismatch');
    }
    const summary = plan.entries.map(entry => ({ role: entry.role, targetPath: entry.targetPath,
      currentHash: entry.currentHash, expectedHash: entry.expectedHash, needsChange: entry.needsChange }));
    if (!options.apply) {
      const value = receipt(plan, { verdict: STARFIELD_VR_PROVIDER_SLOT_DRY_RUN, applied: false,
        changesRequired: summary.filter(row => row.needsChange).length, files: summary });
      // A read-only plan must not erase the durable mutation/recovery record.
      const receiptPath = await archiveReceipt(plan, value);
      return { ok: true, ...value, receiptPath };
    }
    if (plan[ATTENDED]) {
      requireCondition(plan.entries.some(entry => entry.needsChange), 'attended-slot-no-distinct-candidate');
      await verifyAttendedApplication(plan, current, true);
    }
    if (!plan.entries.some(entry => entry.needsChange)) {
      await assertManifestUnchanged(plan);
      await assertCurrentOwned(plan, current);
      const live = await liveSlotBaseline(plan);
      assertManagedSlotBaseline(plan, current, live);
      requireCondition(plan.entries.every(entry => live.find(row => row.role === entry.role)?.beforeSha256
        === entry.expectedHash), 'provider-slot-live-concurrent-change');
      const observedFiles = transactionFiles(plan, { files: live }, 'beforeSha256');
      const retained = current.value?.transaction?.provider === plan.provider
        && current.value.transaction.state === 'COMMITTED' ? current.value.transaction : null;
      current = await writeCurrent(plan, { verdict: STARFIELD_VR_PROVIDER_SLOT_READY, applied: true,
        changed: false, files: observedFiles, ...(retained ? { transaction: retained } : {}) }, current);
      return { ok: true, verdict: STARFIELD_VR_PROVIDER_SLOT_READY, provider: plan.provider,
        applied: true, changed: false, recovered, files: summary, receiptPath: currentReceiptPath(plan) };
    }
    const transaction = await capturedTransaction(plan, current);
    let prepared = false;
    try {
      for (const entry of plan.entries.filter(item => item.needsChange)) {
        await assertCurrentOwned(plan, current);
        const row = transaction.files.find(item => item.role === entry.role);
        const paths = transactionPaths(plan, transaction, row);
        await copyPreserved(entry.sourcePath, paths.next, row.afterSha256);
      }
      await assertManifestUnchanged(plan);
      await verifyLive(plan, transaction, 'beforeSha256');
      current = await writeCurrent(plan, { verdict: 'STARFIELD_VR_PROVIDER_SLOT_PENDING',
        applied: false, transaction }, current);
      prepared = true;
      await checkpoint('prepared');
      assertAttendedApplyLifetime(plan);
      for (const row of transaction.files.filter(item => item.beforeSha256 !== item.afterSha256)) {
        const paths = transactionPaths(plan, transaction, row);
        await assertManifestUnchanged(plan);
        assertAttendedApplyLifetime(plan);
        requireCondition(await optionalHash(paths.target) === row.beforeSha256, 'provider-slot-live-concurrent-change');
        requireCondition(!(await exists(paths.backup)), 'provider-slot-stale-backup:' + row.role);
        await assertCurrentOwned(plan, current);
        if (row.beforeSha256 !== null) {
          await publishOwnedImage(plan, current, paths.target, paths.backup, row.beforeSha256,
            checkpoint, 'backup-ready:' + row.role);
          await checkpoint('backup-published:' + row.role);
          await removeOwnedFile(paths.target, row.beforeSha256, () => assertCurrentOwned(plan, current));
          requireCondition(await sha256File(paths.backup) === row.beforeSha256,
            'provider-slot-backup-concurrent-change:' + row.role);
        }
        await checkpoint('backed-up:' + row.role);
        await publishOwnedImage(plan, current, paths.next, paths.target, row.afterSha256,
          checkpoint, 'install-ready:' + row.role);
        requireCondition(await sha256File(paths.target) === row.afterSha256, 'provider-target-hash-mismatch:' + row.role);
        await checkpoint('installed:' + row.role);
      }
      await verifyLive(plan, transaction, 'afterSha256');
      await assertManifestUnchanged(plan);
      assertAttendedApplyLifetime(plan);
      const files = transactionFiles(plan, transaction, 'afterSha256');
      current = await writeCurrent(plan, { verdict: STARFIELD_VR_PROVIDER_SLOT_READY, applied: true,
        changed: true, files, transaction: { ...transaction, state: 'COMMITTED' } }, current);
      await checkpoint('committed');
      await cleanupTransaction(plan, transaction, current);
      return { ok: true, verdict: STARFIELD_VR_PROVIDER_SLOT_READY, provider: plan.provider,
        applied: true, changed: true, recovered, files, transactionId: transaction.id, receiptPath: currentReceiptPath(plan),
        ...(plan[ATTENDED] ? {state:'COMMITTED', receiptSha256:digest(current.raw), launchAllowed:false} : {}) };
    } catch (error) {
      if (prepared) {
        try {
          const latest = await readCurrent(plan);
          requireCondition(latest.raw === current.raw, 'provider-slot-receipt-concurrent-change');
          if (PENDING.has(latest.value.transaction.state)) await restoreTransaction(plan, latest, checkpoint, 'FAILURE');
        } catch (restoreError) {
          throw new Error(String(error.message) + ';provider-slot-recovery-held:' + String(restoreError.message));
        }
      }
      // An unjournalled failure has not changed the game. Only this invocation's
      // disposable staging copies can be discarded; preserved images remain.
      if (!prepared) for (const row of transaction.files) {
        await removeOwnedFile(transactionPaths(plan, transaction, row).next, row.afterSha256,
          () => assertCurrentOwned(plan, current));
      }
      throw error;
    }
  });
}


function assertAttendedApplyLifetime(plan) {
  const auth = plan[ATTENDED];
  if (!auth) return;
  requireCondition(auth.receipt.payload.expiresAt === auth.binding.launchExpiresAt && auth.receipt.payload.expiresAt > Date.now(),
    'attended-slot-launch-admission-expired');
}

function assertAttendedDecision(auth, action, live, receipt = auth.receipt, now = Date.now()) {
  const result = auth.check({receipt, binding: auth.binding, live, now});
  requireCondition(result.ok === true && result.action === action && result.launchAllowed === false,
    'attended-slot-authority-refused:' + result.reason);
}

async function verifyAttendedApplication(plan, current, consume = false) {
  const auth = plan[ATTENDED];
  assertAttendedApplyLifetime(plan);
  requireCondition(current.raw && plan.providerPackageSha256 === auth.receipt.payload.packageSha256,
    'attended-slot-current-package-or-receipt-missing');
  await assertCurrentOwned(plan, current);
  const live = await liveSlotBaseline(plan);
  assertManagedSlotBaseline(plan, current, live);
  const provider = current.value?.transaction?.state === 'ROLLED_BACK'
    ? current.value.transaction.previous?.provider : current.value?.provider;
  requireCondition(provider === 'mutar-openxr' && current.value.applied === true &&
    auth.binding.provider === 'starfield2vr' && plan.entries.length === ROLES.length,
    'attended-slot-prior-mutar-unproven');
  const expected = ROLES.map(role => plan.entries.find(row => row.role === role)?.expectedHash);
  requireCondition(expected.every((hash, i) => hash && hash === auth.receipt.payload.after[i]),
    'attended-slot-candidate-image-mismatch');
  assertAttendedDecision(auth, 'apply', {gameSha256: plan.gameExecutableSha256,
    transactionId: auth.receipt.payload.transactionId, state: 'PREPARED', provider,
    receiptSha256: digest(current.raw), files: live.map(row => row.beforeSha256)});
  if (consume) {
    const marker = await reserveAttendedAttemptMarker(await realpath(plan.workspaceVrRoot), auth.binding);
    requireCondition(marker.state === 'MARKER_NEW_AND_SYNCED', 'attended-slot-attempt-refused:' + marker.reason);
    await assertCurrentOwned(plan, current);
    assertAttendedApplyLifetime(plan);
  }
}

async function verifyAttendedRestoration(plan, current, tx) {
  const auth = plan[ATTENDED];
  requireCondition(tx.scope === ATTENDED_SCOPE && ['COMMITTED','RESTORING'].includes(tx.state) &&
    tx.id === plan.rollbackTransactionId && tx.previous?.provider === 'mutar-openxr',
    'attended-slot-restore-exact-committed-transaction-required');
  await assertCurrentOwned(plan, current);
  const payload = auth.receipt.payload;
  requireCondition(tx.files.every((row,i) => row.beforeSha256 === payload.before[i] &&
    row.afterSha256 === payload.after[i]), 'attended-slot-restore-journal-image-mismatch');
  const marker = await readAttendedAttemptMarker(await realpath(plan.workspaceVrRoot), auth.binding);
  requireCondition(marker.state === 'EXACT_ATTEMPT_RESTORE_READBACK_ONLY',
    'attended-slot-restore-marker-unproven');
  const live = await liveSlotBaseline(plan);
  const observed = {gameSha256: plan.gameExecutableSha256, transactionId: tx.id, state: tx.state,
    provider: tx.provider, files: live.map(row => row.beforeSha256), process: auth.nativeProcess};
  let origin;
  if (tx.state === 'COMMITTED') {
    requireCondition(!tx.attendedRestore, 'attended-slot-unexpected-restore-origin');
    origin = {committedRaw: current.raw, firstReceipt: auth.receipt};
  } else {
    origin = tx.attendedRestore;
    requireCondition(typeof origin?.committedRaw === 'string' && origin.committedRaw.length <= MAX_JSON_BYTES / 2 &&
      origin.firstReceipt?.payload?.action === 'restore', 'attended-slot-resume-origin-missing');
    const givenOriginal = validateTransaction(plan, JSON.parse(origin.committedRaw));
    const {attendedRestore: ignored, ...currentTx} = tx;
    requireCondition(givenOriginal.state === 'COMMITTED' &&
      sha256Canonical(givenOriginal) === sha256Canonical({...currentTx, state:'COMMITTED'}),
      'attended-slot-resume-foreign-journal');
    const stable = ({issuedAt,expiresAt,...identity}) => sha256Canonical(identity);
    requireCondition(stable(origin.firstReceipt.payload) === stable(payload),
      'attended-slot-resume-foreign-exit-or-issuer-evidence');
    // Historical validation authenticates the persisted original decision;
    // independently require the newly presented signature at real time below.
    assertAttendedDecision(auth,'restore',{...observed,state:'COMMITTED',
      committedReceiptSha256:digest(origin.committedRaw),files:givenOriginal.files.map(row=>row.afterSha256)},
      origin.firstReceipt,origin.firstReceipt.payload.issuedAt);
  }
  requireCondition(origin.committedRaw.length <= MAX_JSON_BYTES / 2 &&
    digest(origin.committedRaw) === payload.committedReceiptSha256, 'attended-slot-resume-original-receipt-mismatch');
  assertAttendedDecision(auth, 'restore', {...observed,committedReceiptSha256:digest(origin.committedRaw)});
  await assertCurrentOwned(plan, current);
  return origin;
}

async function readProtectedAttendedIssuer() {
  requireCondition(process.platform === 'win32', 'attended-slot-protected-windows-issuer-required');
  // Fixed Battle Bridge Windows tool and single existing enrollment; no PATH,
  // environment override, arguments, config file or caller-supplied trust root.
  const exe = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
  const command = [
    '$ErrorActionPreference = "Stop"',
    '$b=[Microsoft.Win32.RegistryKey]::OpenBaseKey([Microsoft.Win32.RegistryHive]::LocalMachine,[Microsoft.Win32.RegistryView]::Registry64)',
    '$k=$null; try {',
    '$k=$b.OpenSubKey("SOFTWARE\\Stephanos\\Starfield2VrAttendedHost",$false)',
    'if(!$k -or $k.GetValue("Contract") -cne "stephanos.starfield2vr.attended-host.v1"){throw "not enrolled"}',
    '$t=[Security.Principal.SecurityIdentifier];$a=$k.GetAccessControl();$ok=@("S-1-5-18","S-1-5-32-544")',
    '$w=[Microsoft.Win32.RegistryRights]::SetValue -bor [Microsoft.Win32.RegistryRights]::CreateSubKey -bor [Microsoft.Win32.RegistryRights]::Delete -bor [Microsoft.Win32.RegistryRights]::ChangePermissions -bor [Microsoft.Win32.RegistryRights]::TakeOwnership',
    'if($a.GetOwner($t).Value -cnotin $ok -or @($a.GetAccessRules($true,$true,$t)|Where-Object {$_.AccessControlType -eq "Allow" -and ($_.RegistryRights -band $w) -ne 0 -and $_.IdentityReference.Value -cnotin $ok}).Count){throw "issuer pin ACL"}',
    '$h=$k.GetValue("AssemblySha256");$p=$k.GetValue("AttendedIssuerSpkiBase64");$d=$k.GetValue("AttendedIssuerSha256")',
    'if($h -isnot [string] -or $h -cnotmatch "^[a-f0-9]{64}$" -or $p -isnot [string] -or $p.Length -gt 172 -or $d -isnot [string] -or $d -cnotmatch "^[a-f0-9]{64}$"){throw "issuer pin absent"}',
    '@{key=$p;sha=$d}|ConvertTo-Json -Compress',
    '} finally {if($k){$k.Dispose()};$b.Dispose()}',
  ].join(';');
  const {stdout} = await promisify(execFile)(exe, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', command],
    {windowsHide: true, timeout: 5000, maxBuffer: 4096});
  const {key,sha} = JSON.parse(stdout);
  const spki = Buffer.from(key, 'base64');
  requireCondition(spki.toString('base64') === key, 'attended-slot-protected-issuer-encoding');
  return createAttendedSlotAdmissionVerifier({authoritySpki: spki, authoritySpkiSha256: sha});
}

// Separate protected host entry point. A request can carry signed evidence but
// cannot select an issuer, supply a clock, or reach this from the generic CLI.
export async function runProtectedAttendedSlot({manifestPath, receipt, binding, nativeProcess} = {}) {
  const staged = structuredClone({receipt, binding, nativeProcess});
  const payload = staged.receipt?.payload;
  requireCondition(payload?.scope === ATTENDED_SCOPE && ['apply','restore'].includes(payload.action) &&
    TRANSACTION_ID.test(payload.transactionId || '') && Array.isArray(payload.before) && Array.isArray(payload.after),
    'attended-slot-request-invalid');
  const check = await readProtectedAttendedIssuer();
  const options = {manifestPath, provider: 'starfield2vr', apply: true, [ATTENDED]: {...staged, check}};
  const outcome = payload.action === 'apply' ? await applyProviderSlot(options)
    : await rollbackProviderSlot({...options, expectedTransactionId: payload.transactionId});
  requireCondition(outcome.transactionId === payload.transactionId && outcome.receiptSha256 &&
    outcome.state === (payload.action === 'apply' ? 'COMMITTED' : 'ROLLED_BACK'),
    'attended-slot-terminal-readback-mismatch');
  return Object.freeze({...outcome, launchAllowed: false});
}

function parseArgs(argv) {
  const args = { manifestPath: '', provider: '', apply: false, operation: 'select',
    titleScreenOnly: false, admissionPath: '' };
  const seen = new Set();
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    requireCondition(!seen.has(value), 'duplicate-argument:' + value);
    seen.add(value);
    if (value === '--manifest') args.manifestPath = argv[++index] ?? '';
    else if (value === '--provider') args.provider = argv[++index] ?? '';
    else if (value === '--apply') args.apply = true;
    else if (value === '--title-screen-only') args.titleScreenOnly = true;
    else if (value === '--admission') args.admissionPath = argv[++index] ?? '';
    else if (value === '--expected-transaction-id') args.expectedTransactionId = argv[++index] ?? '';
    else if (value === '--recover' || value === '--rollback') {
      requireCondition(args.operation === 'select', 'provider-slot-operation-ambiguous');
      args.operation = value.slice(2);
    }
    else throw new Error('unsupported-argument:' + value);
  }
  requireCondition(Boolean(text(args.manifestPath)), 'manifest-path-required');
  requireCondition(Boolean(text(args.provider)), 'provider-required');
  requireCondition(!args.titleScreenOnly || args.provider === 'starfield2vr',
    'title-screen-scope-provider-mismatch');
  requireCondition(!args.titleScreenOnly || Boolean(text(args.admissionPath)),
    'title-screen-admission-path-required');
  requireCondition(!seen.has('--expected-transaction-id') || args.operation === 'rollback' && args.titleScreenOnly,
    'provider-slot-rollback-selector-invalid');
  return args;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const args = parseArgs(process.argv.slice(2));
    const operation = args.operation === 'recover' ? recoverProviderSlot
      : args.operation === 'rollback' ? rollbackProviderSlot : applyProviderSlot;
    const result = await operation(args);
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  } catch (error) {
    process.stderr.write(JSON.stringify({
      ok: false,
      verdict: 'STARFIELD_VR_PROVIDER_SLOT_BLOCKED',
      error: String(error?.message ?? error),
    }, null, 2) + '\n');
    process.exitCode = 2;
  }
}
