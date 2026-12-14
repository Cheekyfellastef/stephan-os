import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { copyFile, link, lstat, mkdir, open, readFile, realpath, rename, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { STARFIELD2VR_REPOSITORY, inspectStarfield2VrNativeQualification, starfield2VrQualificationBlockers } from '../shared/agents/starfieldVrLaunchPolicy.mjs';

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

async function providerSlotContext({ manifestPath, provider }) {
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

  // Recovery depends on the bound game and preserved old images, not on the
  // health or continued existence of the candidate that is being reversed.
  if (provider === 'starfield2vr') {
    const native = inspectStarfield2VrNativeQualification();
    requireCondition(native.ok === true, native.blocker);
  }
  return { manifest, context: Object.freeze({ manifestPath: path.resolve(manifestPath),
    workspaceVrRoot, providerRoot, gameRoot, gameRootIdentity: rootIdentity,
    gameExecutablePath, gameExecutableSha256,
    gameContextSha256: gameContextDigest(manifest),
    liveSlotPath, provider, providerVersion: text(manifest.providers?.[provider]?.version),
    providerStatus: text(manifest.providers?.[provider]?.status) }) };
}

export async function buildProviderSlotPlan(options) {
  const { manifest, context } = await providerSlotContext(options);
  const { provider, providerRoot, gameRoot, gameExecutableSha256 } = context;
  const providerSpec = manifest?.providers?.[provider];
  requireCondition(providerSpec && typeof providerSpec === 'object', 'provider-not-in-cache');
  requireCondition(Array.isArray(providerSpec.files) && providerSpec.files.length > 0, 'provider-cache-files-missing');
  if (provider === 'starfield2vr') {
    requireCondition(providerSpec.status === 'verified-source', 'starfield2vr-provider-not-qualified');
    requireCondition(providerSpec.repository === STARFIELD2VR_REPOSITORY, 'starfield2vr-repository-mismatch');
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
    gameExecutableSha256: plan.gameExecutableSha256, ...payload };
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
    const native = inspectStarfield2VrNativeQualification();
    requireCondition(native.ok === true, native.blocker);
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
  if (value.transaction) validateTransaction(plan, value);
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
  const current = await buildProviderSlotPlan({ manifestPath: plan.manifestPath, provider: plan.provider });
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

async function capturedTransaction(plan, current) {
  await assertCurrentOwned(plan, current);
  const files = [];
  for (const role of ROLES) {
    const beforeSha256 = await optionalHash(path.join(plan.gameRoot, ROLE_TARGETS[role]));
    const entry = plan.entries.find(item => item.role === role);
    files.push({ role, beforeSha256, afterSha256: entry?.expectedHash || beforeSha256 });
  }
  const previous = current.value?.verdict === STARFIELD_VR_PROVIDER_SLOT_READY
    && ALLOWED_PROVIDERS.has(current.value.provider)
    && Array.isArray(current.value.files) && current.value.files.length > 0
    && current.value.files.every(file => files.find(row => row.role === file.role)?.beforeSha256
      === (file.sha256 || file.expectedHash))
    ? { provider: current.value.provider, version: text(current.value.providerVersion) } : null;
  const transaction = { schemaVersion: TRANSACTION_SCHEMA, id: randomUUID(), state: 'PREPARED',
    provider: plan.provider, providerVersion: plan.providerVersion, previous, files };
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

async function restoreTransaction(plan, current, checkpoint, reason) {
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
      transaction: { ...transaction, state: 'RESTORING' } }, current);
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
    receiptPath: currentReceiptPath(plan) };
}

export async function recoverProviderSlot(options, adapters = {}) {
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
  return lockedOperation(options, adapters, async (plan, current, checkpoint) => {
    const transaction = current.value?.transaction;
    requireCondition(transaction && transaction.provider === plan.provider
      && ['COMMITTED', 'ROLLED_BACK', 'RESTORING'].includes(transaction.state), 'provider-slot-rollback-unavailable');
    // Rollback reverses only this captured slot transaction. It grants no
    // promotion, save-load proof, game launch, or qualification authority.
    requireCondition(options.apply === true, 'provider-slot-rollback-apply-required');
    if (transaction.state === 'COMMITTED') await verifyLive(plan, transaction, 'afterSha256');
    if (transaction.state === 'ROLLED_BACK') await verifyLive(plan, transaction, 'beforeSha256');
    return restoreTransaction(plan, current, checkpoint, 'REQUESTED');
  });
}

export async function applyProviderSlot(options, adapters = {}) {
  return lockedOperation(options, adapters, async (initialPlan, initialCurrent, checkpoint) => {
    let plan = initialPlan, current = initialCurrent, recovered = false;
    if (current.value?.transaction && PENDING.has(current.value.transaction.state)) {
      requireCondition(options.apply === true, 'provider-slot-recovery-required');
      await restoreTransaction(plan, current, checkpoint, 'INTERRUPTED');
      recovered = true;
      current = await readCurrent(plan);
    }
    if (current.value?.transaction && options.apply) await cleanupTransaction(plan, current.value.transaction, current);
    await assertNoStaleBackups(plan);
    plan = await buildProviderSlotPlan(options);
    requireCondition(plan.gameRootIdentity === initialPlan.gameRootIdentity,
      'provider-slot-game-root-concurrent-change');
    const summary = plan.entries.map(entry => ({ role: entry.role, targetPath: entry.targetPath,
      currentHash: entry.currentHash, expectedHash: entry.expectedHash, needsChange: entry.needsChange }));
    if (!options.apply) {
      const value = receipt(plan, { verdict: STARFIELD_VR_PROVIDER_SLOT_DRY_RUN, applied: false,
        changesRequired: summary.filter(row => row.needsChange).length, files: summary });
      // A read-only plan must not erase the durable mutation/recovery record.
      const receiptPath = await archiveReceipt(plan, value);
      return { ok: true, ...value, receiptPath };
    }
    if (!plan.entries.some(entry => entry.needsChange)) {
      await assertManifestUnchanged(plan);
      const retained = current.value?.transaction?.provider === plan.provider
        && current.value.transaction.state === 'COMMITTED' ? current.value.transaction : null;
      current = await writeCurrent(plan, { verdict: STARFIELD_VR_PROVIDER_SLOT_READY, applied: true,
        changed: false, files: summary, ...(retained ? { transaction: retained } : {}) }, current);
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
      for (const row of transaction.files.filter(item => item.beforeSha256 !== item.afterSha256)) {
        const paths = transactionPaths(plan, transaction, row);
        await assertManifestUnchanged(plan);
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
      const files = transactionFiles(plan, transaction, 'afterSha256');
      current = await writeCurrent(plan, { verdict: STARFIELD_VR_PROVIDER_SLOT_READY, applied: true,
        changed: true, files, transaction: { ...transaction, state: 'COMMITTED' } }, current);
      await checkpoint('committed');
      await cleanupTransaction(plan, transaction, current);
      return { ok: true, verdict: STARFIELD_VR_PROVIDER_SLOT_READY, provider: plan.provider,
        applied: true, changed: true, recovered, files, receiptPath: currentReceiptPath(plan) };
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

function parseArgs(argv) {
  const args = { manifestPath: '', provider: '', apply: false, operation: 'select' };
  const seen = new Set();
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    requireCondition(!seen.has(value), 'duplicate-argument:' + value);
    seen.add(value);
    if (value === '--manifest') args.manifestPath = argv[++index] ?? '';
    else if (value === '--provider') args.provider = argv[++index] ?? '';
    else if (value === '--apply') args.apply = true;
    else if (value === '--recover' || value === '--rollback') {
      requireCondition(args.operation === 'select', 'provider-slot-operation-ambiguous');
      args.operation = value.slice(2);
    }
    else throw new Error('unsupported-argument:' + value);
  }
  requireCondition(Boolean(text(args.manifestPath)), 'manifest-path-required');
  requireCondition(Boolean(text(args.provider)), 'provider-required');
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
