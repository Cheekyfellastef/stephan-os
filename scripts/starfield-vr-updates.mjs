import { createHash, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { lstat, mkdir, open, readFile, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { createServer } from 'node:net';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import {
  STARFIELD_VR_UPDATES_SCHEMA, STARFIELD_VR_UPDATE_PROVIDERS, MAX_UPDATE_ASSET_BYTES,
  selectStarfieldVrUpdate, assessUpdateCompatibility, automaticUpdateCheckDue,
  projectStarfieldVrUpdates, updateProvider, validReleaseAssetUrl,
} from '../shared/agents/starfieldVrUpdatesV1.mjs';

const execFileAsync = promisify(execFile);
const MANIFEST_SCHEMA = 'stephanos.starfield-vr-provider-cache.v1';
const MANIFEST_NAME = 'starfield-vr-provider-cache.json';
const ACTIONS = new Set(['status', 'check', 'automatic', 'rollback', 'pin', 'unpin', 'experimental-on', 'experimental-off']);
const SETTINGS = new Set(['pin', 'unpin', 'experimental-on', 'experimental-off']);
const MAX_MANIFEST_BYTES = 1024 * 1024;
const MAX_RELEASE_LIST_BYTES = 2 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 15000;
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const ensure = (condition, code) => { if (!condition) throw new Error(code); };
const safeCode = error => /^[a-z0-9:-]{1,160}$/i.test(error?.message || '') ? error.message : 'update-operation-failed';

// Fixed local paths are resolved by the adapter. The public CLI has no path,
// URL, executable, command, proof, authority or promotion argument.
export function canonicalVrRoot() {
  ensure(process.platform === 'win32', 'windows-host-required');
  ensure(Boolean(process.env.USERPROFILE), 'windows-profile-unavailable');
  return path.join(process.env.USERPROFILE, 'Documents', 'Stephanos-openclaw-workspace', 'vr');
}

async function assertNoLinks(filePath, { missingLeaf = false } = {}) {
  const absolute = path.resolve(filePath);
  const root = path.parse(absolute).root;
  let cursor = root;
  for (const part of path.relative(root, absolute).split(path.sep).filter(Boolean)) {
    cursor = path.join(cursor, part);
    try { ensure(!(await lstat(cursor)).isSymbolicLink(), 'update-reparse-path-blocked'); }
    catch (error) { if (missingLeaf && error.code === 'ENOENT') return; throw error; }
  }
}

async function readManifest(vrRoot) {
  const manifestPath = path.join(vrRoot, MANIFEST_NAME);
  await assertNoLinks(manifestPath);
  const info = await stat(manifestPath);
  ensure(info.isFile() && info.size <= MAX_MANIFEST_BYTES, 'provider-cache-size-invalid');
  const raw = await readFile(manifestPath, 'utf8');
  const manifest = JSON.parse(raw);
  ensure(manifest?.schemaVersion === MANIFEST_SCHEMA && manifest.providers && typeof manifest.providers === 'object', 'provider-cache-schema-invalid');
  if (manifest.updates) ensure(manifest.updates.schemaVersion === STARFIELD_VR_UPDATES_SCHEMA, 'update-state-schema-invalid');
  return { manifestPath, raw, manifest };
}

async function writeManifest(snapshot) {
  const { manifestPath, manifest, raw } = snapshot;
  const next = JSON.stringify(manifest, null, 2) + '\n';
  ensure(Buffer.byteLength(next) <= MAX_MANIFEST_BYTES, 'provider-cache-size-invalid');
  await assertNoLinks(manifestPath);
  ensure(await readFile(manifestPath, 'utf8') === raw, 'provider-cache-concurrent-change');
  const temporary = `${manifestPath}.updates-${randomUUID()}.tmp`;
  const handle = await open(temporary, 'wx', 0o600);
  try { await handle.writeFile(next, 'utf8'); await handle.sync(); }
  finally { await handle.close(); }
  try {
    ensure(await readFile(manifestPath, 'utf8') === raw, 'provider-cache-concurrent-change');
    await rename(temporary, manifestPath);
  } finally { await rm(temporary, { force: true }); }
}

export async function withUpdateLock(vrRoot, operation) {
  await assertNoLinks(vrRoot);
  ensure(['win32', 'linux'].includes(process.platform), 'update-lock-platform-unsupported');
  const root = process.platform === 'win32' ? path.resolve(vrRoot).toLowerCase() : path.resolve(vrRoot);
  const identity = 'Stephanos.StarfieldVrUpdates-' + sha256(root).slice(0, 40);
  const address = process.platform === 'win32' ? '\\\\.\\pipe\\' + identity : '\0' + identity;
  // This fixed, data-free local IPC binding is only an OS-lifetime mutex. It
  // opens no TCP port, receives no commands and returns no data. A terminated
  // owner cannot leave a persistent lock file behind. libuv uses FIRST_PIPE_INSTANCE
  // for the Windows bind; Linux uses an abstract (non-filesystem) socket.
  const owner = createServer(socket => socket.destroy());
  owner.maxConnections = 1;
  await new Promise((resolve, reject) => {
    owner.once('error', error => reject(error.code === 'EADDRINUSE' ? new Error('update-already-running') : error));
    owner.listen({ path: address, exclusive: true }, resolve);
  });
  try { return await operation(); }
  finally { await new Promise(resolve => owner.close(resolve)); }
}

async function boundedBody(response, limit) {
  ensure(response.ok && response.body, 'upstream-request-failed');
  const declared = response.headers.get('content-length');
  if (declared) ensure(/^\d+$/.test(declared) && Number(declared) <= limit, 'upstream-body-too-large');
  const chunks = [];
  let length = 0;
  const reader = response.body.getReader();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      ensure(length <= limit, 'upstream-body-too-large');
      chunks.push(Buffer.from(value));
    }
  } finally { await reader.cancel().catch(() => {}); }
  return Buffer.concat(chunks);
}

export async function fetchOfficialReleases(provider, { fetchImpl = fetch } = {}) {
  const spec = updateProvider(provider);
  const response = await fetchImpl(`https://api.github.com/repos/${spec.repository}/releases?per_page=30`, {
    headers: { accept: 'application/vnd.github+json', 'user-agent': 'Stephanos-Starfield-VR-Updates' },
    redirect: 'error', signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  return JSON.parse((await boundedBody(response, MAX_RELEASE_LIST_BYTES)).toString('utf8'));
}

function allowedAssetRedirect(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password
      && !parsed.port && ['release-assets.githubusercontent.com', 'objects.githubusercontent.com'].includes(parsed.hostname);
  } catch { return false; }
}

export async function downloadOfficialAsset(candidate, { fetchImpl = fetch } = {}) {
  ensure(validReleaseAssetUrl(candidate.provider, candidate.version, candidate.asset.name, candidate.asset.url), 'release-asset-url-invalid');
  let url = candidate.asset.url;
  const signal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  let response;
  for (let redirects = 0; redirects <= 3; redirects += 1) {
    response = await fetchImpl(url, { redirect: 'manual', signal });
    if (![301, 302, 303, 307, 308].includes(response.status)) break;
    const next = response.headers.get('location');
    await response.body?.cancel();
    ensure(redirects < 3 && allowedAssetRedirect(next), 'release-asset-redirect-blocked');
    url = next;
  }
  const bytes = await boundedBody(response, Math.min(candidate.asset.size, MAX_UPDATE_ASSET_BYTES));
  ensure(bytes.length === candidate.asset.size, 'release-asset-size-mismatch');
  ensure(sha256(bytes) === candidate.asset.sha256, 'release-asset-hash-mismatch');
  ensure(bytes.length >= 4 && bytes.readUInt32LE(0) === 0x04034b50, 'release-asset-not-zip');
  return bytes;
}

export async function observeUpdateAdmission() {
  if (process.platform !== 'win32') return { allowed: false, reason: 'windows-host-required' };
  const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const governor = path.join(repositoryRoot, 'scripts', 'windows', 'run-vr-resource-governor.ps1');
  const executable = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  try {
    const { stdout } = await execFileAsync(executable, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', governor, '-Action', 'ObserveAdmission'], {
      windowsHide: true, timeout: 10000, maxBuffer: 8192,
    });
    const receipt = JSON.parse(stdout.replace(/^\uFEFF/, '').trim());
    const age = Date.now() - Date.parse(receipt.observedAtUtc);
    const valid = receipt.schemaVersion === 'stephanos.gaming-resource-admission-observation.v1'
      && receipt.readOnly === true && age >= 0 && age < 10000
      && receipt.signalActive === false && receipt.preparePending === false
      && ['AUTO', 'FORCE_OFF'].includes(receipt.overrideMode);
    return { allowed: valid, reason: valid ? 'idle-observed' : 'gaming-or-vr-admission-held' };
  } catch { return { allowed: false, reason: 'gaming-resource-observation-unavailable' }; }
}

async function stageArchive(vrRoot, candidate, bytes) {
  // Digest-addressed, cache-only preparation. Never extract, execute, rewrite
  // existing provider files, change a live slot, touch settings or touch saves.
  const destination = path.join(vrRoot, 'providers', candidate.provider, 'updates', candidate.asset.sha256);
  await assertNoLinks(destination, { missingLeaf: true });
  await mkdir(destination, { recursive: true });
  await assertNoLinks(destination);
  const archivePath = path.join(destination, 'release.zip');
  try {
    await assertNoLinks(archivePath);
    const info = await stat(archivePath);
    ensure(info.isFile(), 'staged-asset-not-regular');
    if (info.size === candidate.asset.size && sha256(await readFile(archivePath)) === candidate.asset.sha256) return archivePath;
    // Only this disposable digest-addressed archive can be replaced. A damaged
    // cache entry never grants authority over a working package or game file.
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const temporary = path.join(destination, `.release-${randomUUID()}.tmp`);
  const handle = await open(temporary, 'wx', 0o600);
  try { await handle.writeFile(bytes); await handle.sync(); }
  finally { await handle.close(); }
  try { await assertNoLinks(archivePath, { missingLeaf: true }); await rename(temporary, archivePath); }
  finally { await rm(temporary, { force: true }); }
  return archivePath;
}

export async function runStarfieldVrUpdates({ action, provider, vrRoot, now = new Date(), fetchImpl = fetch, observeAdmission = observeUpdateAdmission, lockOperation = withUpdateLock }) {
  ensure(ACTIONS.has(action), 'update-action-not-allowlisted');
  if (provider) updateProvider(provider);
  if (SETTINGS.has(action) || action === 'rollback') ensure(Boolean(provider), 'update-provider-required');
  if (action === 'status') return projectStarfieldVrUpdates((await readManifest(vrRoot)).manifest, { now });
  const result = await lockOperation(vrRoot, async () => {
    const snapshot = await readManifest(vrRoot);
    const manifest = snapshot.manifest;
    manifest.updates ||= { schemaVersion: STARFIELD_VR_UPDATES_SCHEMA, providers: {} };
    const updates = manifest.updates;
    updates.providers ||= {};
    if (SETTINGS.has(action)) {
      const state = updates.providers[provider] ||= {};
      if (action === 'pin') {
        ensure(Boolean(manifest.providers[provider]?.version), 'no-current-version-to-pin');
        state.pinned = true; state.pinnedVersion = manifest.providers[provider].version;
      } else if (action === 'unpin') { state.pinned = false; delete state.pinnedVersion; }
      else {
        state.experimentalOptIn = action === 'experimental-on';
        delete state.check;
        if (!state.experimentalOptIn && state.candidate?.prerelease === true) delete state.candidate;
        state.status = 'CHECK_DUE';
      }
      await writeManifest(snapshot);
      return projectStarfieldVrUpdates(manifest, { now });
    }
    if (action === 'rollback') {
      return projectStarfieldVrUpdates(manifest, { now, status: 'BLOCKED', detail: 'native-rollback-execution-not-commissioned' });
    }
    const gameIdentity = sha256(JSON.stringify([manifest.gameExecutableSha256, manifest.gameVersion, manifest.distribution]));
    const selectedProviders = (provider ? [provider] : Object.keys(STARFIELD_VR_UPDATE_PROVIDERS))
      .filter(selected => action !== 'automatic' || automaticUpdateCheckDue(updates.providers[selected], now, gameIdentity));
    if (!selectedProviders.length) return projectStarfieldVrUpdates(manifest, { now });
    const admission = await observeAdmission();
    if (admission.allowed !== true) return projectStarfieldVrUpdates(manifest, { now, status: 'DEFERRED', detail: admission.reason });
    for (const selected of selectedProviders) {
      const state = updates.providers[selected] ||= {};
      state.check = { attemptedAtUtc: now.toISOString(), gameIdentity, outcome: 'IN_PROGRESS' };
      try {
        const releases = await fetchOfficialReleases(selected, { fetchImpl });
        const selectedRelease = selectStarfieldVrUpdate(selected, releases, { experimentalOptIn: state.experimentalOptIn === true, now });
        state.status = selectedRelease.status;
        if (!selectedRelease.ok) { state.detail = 'The official release needs inspection before preparation.'; continue; }
        const candidate = selectedRelease.candidate;
        state.candidate = candidate;
        const sameVersion = candidate.version.replace(/^v/, '').toLowerCase() === String(manifest.providers[selected]?.version || '').replace(/^v/, '').toLowerCase();
        if (sameVersion) {
          state.status = 'CURRENT_VERSION_RETAINED';
          state.detail = 'Current release retained; local patches and existing qualification are unchanged.';
          continue;
        }
        const compatible = assessUpdateCompatibility(candidate, manifest);
        if (!compatible.ok) {
          state.status = 'COMPATIBILITY_HELD'; state.detail = compatible.blockers.join('; '); continue;
        }
        const beforeDownload = await observeAdmission();
        if (beforeDownload.allowed !== true) { state.status = 'DEFERRED'; state.detail = beforeDownload.reason; continue; }
        const bytes = await downloadOfficialAsset(candidate, { fetchImpl });
        const beforeStaging = await observeAdmission();
        if (beforeStaging.allowed !== true) { state.status = 'DEFERRED'; state.detail = beforeStaging.reason; continue; }
        candidate.archivePath = await stageArchive(vrRoot, candidate, bytes);
        candidate.stagedAtUtc = now.toISOString();
        candidate.status = 'STAGED_AWAITING_QUALIFICATION';
        state.status = candidate.status;
        state.detail = state.pinned === true
          ? 'Package verified and staged. Your current version is pinned.'
          : 'Package verified and staged. Native compatibility, patches, startup, save/load and rollback proof are required before activation.';
      } catch (error) { state.status = 'CHECK_FAILED'; state.detail = safeCode(error); }
      finally {
        state.check.outcome = state.status;
      }
    }
    updates.checkedAtUtc = now.toISOString();
    await writeManifest(snapshot);
    return projectStarfieldVrUpdates(manifest, { now });
  });
  if (['experimental-on', 'experimental-off'].includes(action)) {
    // Persist the explicit channel choice first, then use the same guarded
    // automatic path without requiring an extra Check now click.
    return runStarfieldVrUpdates({ action: 'automatic', provider, vrRoot, now, fetchImpl, observeAdmission, lockOperation });
  }
  return result;
}

export function parseUpdateArgs(argv) {
  const result = {};
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    ensure(['--action', '--provider'].includes(key), 'update-argument-not-allowlisted');
    const field = key.slice(2);
    ensure(!Object.hasOwn(result, field), 'duplicate-update-argument');
    result[field] = argv[++index];
    ensure(typeof result[field] === 'string' && !result[field].startsWith('--'), 'update-argument-missing');
  }
  ensure(ACTIONS.has(result.action), 'update-action-not-allowlisted');
  if (result.provider) updateProvider(result.provider);
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const result = await runStarfieldVrUpdates({ ...parseUpdateArgs(process.argv.slice(2)), vrRoot: canonicalVrRoot() });
    process.stdout.write(JSON.stringify(result) + '\n');
  } catch (error) {
    const result = projectStarfieldVrUpdates(null, { status: 'BLOCKED', detail: safeCode(error) });
    process.stdout.write(JSON.stringify(result) + '\n');
    process.exitCode = 2;
  }
}
