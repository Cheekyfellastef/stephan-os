import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  selectStarfieldVrUpdate, assessStarfieldVrUpdatePromotion, automaticUpdateCheckDue,
  projectStarfieldVrUpdates, MAX_UPDATE_ASSET_BYTES,
} from '../shared/agents/starfieldVrUpdatesV1.mjs';
import { runStarfieldVrUpdates as runUpdates, downloadOfficialAsset, parseUpdateArgs, withUpdateLock } from './starfield-vr-updates.mjs';

// File/network-policy fixtures inject an in-process exclusion adapter. Actual
// cross-process exclusion and crash recovery have a separate required native
// test below, including on the hosted Windows job.
const heldFixtures = new Set();
async function fixtureLock(root, operation) {
  if (heldFixtures.has(root)) throw new Error('update-already-running');
  heldFixtures.add(root);
  try { return await operation(); } finally { heldFixtures.delete(root); }
}
const runStarfieldVrUpdates = options => runUpdates({ ...options, lockOperation: fixtureLock });

const NOW = new Date('2026-12-03T09:00:00Z');
const HASH = 'a'.repeat(64);
const archive = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('test-only-cache-payload')]);
const digest = createHash('sha256').update(archive).digest('hex');
function release(provider = 'starfield2vr', extra = {}) {
  const newer = provider === 'starfield2vr';
  const repository = newer ? 'Kingmemarley/Starfield2VR' : 'mutars/starfield2vr';
  const version = newer ? 'v1.3.0' : 'v2.0.1.Public';
  const name = newer ? 'Starfield2VR-v1.3.0-Starfield-1.16.244.zip' : 'starfield-vr-openxr-v2.0.1.Public.zip';
  return {
    id: newer ? 462562265 : 317580541, tag_name: version, draft: false, prerelease: false,
    published_at: '2026-11-29T18:19:50Z', body: 'Official release notes',
    assets: [{ name, size: archive.length, digest: `sha256:${digest}`, browser_download_url: `https://github.com/${repository}/releases/download/${version}/${name}` }],
    ...extra,
  };
}
async function fixture(t, overrides = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'starfield-updates-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const vrRoot = path.join(root, 'vr');
  await mkdir(vrRoot);
  const manifest = {
    schemaVersion: 'stephanos.starfield-vr-provider-cache.v1',
    gameVersion: '1.16.244', distribution: 'steam', gameExecutableSha256: HASH,
    providers: { 'mutar-openxr': { version: 'v2.0.1.Public', files: [{ sha256: 'b'.repeat(64) }] } },
    ...overrides,
  };
  const manifestPath = path.join(vrRoot, 'starfield-vr-provider-cache.json');
  await writeFile(manifestPath, JSON.stringify(manifest));
  return { root, vrRoot, manifest, manifestPath };
}
function transport({ failProvider = '', redirects = false } = {}) {
  const requests = [];
  const fetchImpl = async url => {
    requests.push(url);
    if (url.includes('api.github.com')) {
      const provider = url.includes('/mutars/') ? 'mutar-openxr' : 'starfield2vr';
      if (provider === failProvider) return new Response('unavailable', { status: 503 });
      return Response.json([release(provider)]);
    }
    if (redirects && url.startsWith('https://github.com/')) return new Response(null, { status: 302, headers: { location: 'https://release-assets.githubusercontent.com/fixed-asset' } });
    return new Response(archive);
  };
  return { fetchImpl, requests };
}
const idle = async () => ({ allowed: true, reason: 'idle-observed' });

test('release selection keeps the two repositories distinct and excludes prereleases by default', () => {
  const stable = release();
  const preview = release('starfield2vr', { id: 999, published_at: '2026-12-02T00:00:00Z', prerelease: true });
  assert.equal(selectStarfieldVrUpdate('starfield2vr', [preview, stable], { now: NOW }).candidate.releaseId, stable.id);
  assert.equal(selectStarfieldVrUpdate('starfield2vr', [preview, stable], { now: NOW, experimentalOptIn: true }).candidate.releaseId, 999);
  const crossed = release('mutar-openxr');
  assert.equal(selectStarfieldVrUpdate('starfield2vr', [crossed], { now: NOW }).ok, false);
  assert.equal(selectStarfieldVrUpdate('starfield2vr', [release('starfield2vr', { draft: true })], { now: NOW }).candidate, null);
});

test('ambiguous assets, installers, missing digests, oversized files and foreign URLs cannot become candidates', () => {
  for (const mutate of [
    r => r.assets.push({ ...r.assets[0] }),
    r => r.assets[0].name = 'Starfield2VR-Setup-1.3.0.exe',
    r => delete r.assets[0].digest,
    r => r.assets[0].size = MAX_UPDATE_ASSET_BYTES + 1,
    r => r.assets[0].browser_download_url = 'https://example.invalid/mod.zip',
  ]) {
    const r = release(); mutate(r);
    assert.equal(selectStarfieldVrUpdate('starfield2vr', [r], { now: NOW }).ok, false);
  }
});

test('staging checks official bytes without changing working provider files, profiles, settings or saves', async t => {
  const fx = await fixture(t);
  const sentinels = ['game/dxgi.dll', 'game/openxr_loader.dll', 'saves/Save1.sfs', 'vr/starfield-vr-launch-profile-mutar-openxr.json', 'game/sfvr/settings.json'];
  for (const name of sentinels) { await mkdir(path.dirname(path.join(fx.root, name)), { recursive: true }); await writeFile(path.join(fx.root, name), `existing:${name}`); }
  const net = transport({ redirects: true });
  const result = await runStarfieldVrUpdates({ action: 'automatic', vrRoot: fx.vrRoot, now: NOW, observeAdmission: idle, fetchImpl: net.fetchImpl });
  const state = result.providers.find(item => item.provider === 'starfield2vr');
  assert.equal(state.status, 'STAGED_AWAITING_QUALIFICATION');
  assert.equal(state.canRollback, false);
  const stored = JSON.parse(await readFile(fx.manifestPath, 'utf8'));
  assert.deepEqual(stored.providers, fx.manifest.providers);
  assert.equal(stored.updates.providers.starfield2vr.candidate.asset.sha256, digest);
  assert.deepEqual(await readFile(stored.updates.providers.starfield2vr.candidate.archivePath), archive);
  for (const name of sentinels) assert.equal(await readFile(path.join(fx.root, name), 'utf8'), `existing:${name}`);
  assert.ok(net.requests.some(url => url.startsWith('https://release-assets.githubusercontent.com/')));
  assert.ok(Buffer.byteLength(JSON.stringify(result)) < 32768);
});

test('unknown or different game/distribution holds download while keeping release notes visible', async t => {
  for (const overrides of [{ gameVersion: '1.16.236' }, { distribution: 'xbox' }, { gameVersion: undefined }]) {
    const fx = await fixture(t, overrides); const net = transport();
    const result = await runStarfieldVrUpdates({ action: 'check', provider: 'starfield2vr', vrRoot: fx.vrRoot, now: NOW, observeAdmission: idle, fetchImpl: net.fetchImpl });
    assert.equal(result.providers[1].status, 'COMPATIBILITY_HELD');
    assert.equal(result.providers[1].releaseNotes, 'Official release notes');
    assert.equal(net.requests.length, 1);
    assert.deepEqual(JSON.parse(await readFile(fx.manifestPath, 'utf8')).providers, fx.manifest.providers);
  }
});

test('gaming hold performs no network or cache write and admission is checked again before staging', async t => {
  const fx = await fixture(t); const before = await readFile(fx.manifestPath, 'utf8'); const net = transport();
  const held = await runStarfieldVrUpdates({ action: 'check', vrRoot: fx.vrRoot, now: NOW, observeAdmission: async () => ({ allowed: false, reason: 'gaming-or-vr-admission-held' }), fetchImpl: net.fetchImpl });
  assert.equal(held.status, 'DEFERRED'); assert.equal(net.requests.length, 0);
  assert.equal(await readFile(fx.manifestPath, 'utf8'), before);
  let observations = 0;
  const result = await runStarfieldVrUpdates({ action: 'check', provider: 'starfield2vr', vrRoot: fx.vrRoot, now: NOW, fetchImpl: net.fetchImpl,
    observeAdmission: async () => ({ allowed: ++observations < 3, reason: 'gaming-started' }) });
  assert.equal(result.providers[1].status, 'DEFERRED');
  assert.equal((await readdir(fx.vrRoot)).includes('providers'), false);
});

test('automatic checks are throttled but Check now bypasses the throttle; one feed failure does not suppress the other', async t => {
  const fx = await fixture(t); const net = transport({ failProvider: 'mutar-openxr' });
  const args = { vrRoot: fx.vrRoot, now: NOW, observeAdmission: idle, fetchImpl: net.fetchImpl };
  const first = await runStarfieldVrUpdates({ ...args, action: 'automatic' });
  assert.equal(first.providers[0].status, 'CHECK_FAILED'); assert.equal(first.providers[1].status, 'STAGED_AWAITING_QUALIFICATION');
  const count = net.requests.length;
  await runStarfieldVrUpdates({ ...args, action: 'automatic' }); assert.equal(net.requests.length, count);
  await runStarfieldVrUpdates({ ...args, action: 'check' }); assert.ok(net.requests.length > count);
  assert.equal(automaticUpdateCheckDue({ checkedAtUtc: '2026-12-04T00:00:00Z' }, NOW), true);
});

test('pin and experimental preferences persist without mutating any provider or inventing rollback readiness', async t => {
  const fx = await fixture(t);
  for (const action of ['pin', 'experimental-on']) await runStarfieldVrUpdates({ action, provider: 'mutar-openxr', vrRoot: fx.vrRoot, now: NOW });
  let result = await runStarfieldVrUpdates({ action: 'status', vrRoot: fx.vrRoot, now: NOW });
  assert.equal(result.providers[0].pinned, true); assert.equal(result.providers[0].experimentalOptIn, true);
  assert.deepEqual(JSON.parse(await readFile(fx.manifestPath, 'utf8')).providers, fx.manifest.providers);
  const before = await readFile(fx.manifestPath, 'utf8');
  result = await runStarfieldVrUpdates({ action: 'rollback', provider: 'mutar-openxr', vrRoot: fx.vrRoot, now: NOW });
  assert.equal(result.status, 'BLOCKED'); assert.equal(result.detail, 'native-rollback-execution-not-commissioned');
  assert.equal(await readFile(fx.manifestPath, 'utf8'), before);
  for (const action of ['unpin', 'experimental-off']) await runStarfieldVrUpdates({ action, provider: 'mutar-openxr', vrRoot: fx.vrRoot, now: NOW });
  result = await runStarfieldVrUpdates({ action: 'status', vrRoot: fx.vrRoot, now: NOW });
  assert.equal(result.providers[0].pinned, false); assert.equal(result.providers[0].experimentalOptIn, false);
});

test('bad downloads and redirects cannot reach cache preparation', async () => {
  const candidate = selectStarfieldVrUpdate('starfield2vr', [release()], { now: NOW }).candidate;
  await assert.rejects(downloadOfficialAsset(candidate, { fetchImpl: async () => new Response(Buffer.alloc(archive.length)) }), /hash-mismatch/);
  await assert.rejects(downloadOfficialAsset(candidate, { fetchImpl: async () => new Response(Buffer.alloc(archive.length + 1)) }), /body-too-large/);
  let requests = 0;
  await assert.rejects(downloadOfficialAsset(candidate, { fetchImpl: async () => { requests++; return new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/private' } }); } }), /redirect-blocked/);
  assert.equal(requests, 1);
});

test('manifest concurrency and filesystem indirection fail closed without clearing someone else’s state', async t => {
  const fx = await fixture(t);
  await fixtureLock(fx.vrRoot, async () => {
    await assert.rejects(runStarfieldVrUpdates({ action: 'pin', provider: 'mutar-openxr', vrRoot: fx.vrRoot }), /already-running/);
  });
  const target = path.join(fx.root, 'external'); await mkdir(target);
  await symlink(target, path.join(fx.vrRoot, 'providers'), process.platform === 'win32' ? 'junction' : 'dir');
  const result = await runStarfieldVrUpdates({ action: 'check', provider: 'starfield2vr', vrRoot: fx.vrRoot, now: NOW, observeAdmission: idle, fetchImpl: transport().fetchImpl });
  assert.equal(result.providers[1].status, 'CHECK_FAILED'); assert.equal(result.providers[1].detail, 'update-reparse-path-blocked');
  assert.deepEqual(await readdir(target), []);
});

test('a single-provider Check now never suppresses the other provider and deferred checks retry promptly', async t => {
  const fx = await fixture(t); const net = transport();
  const args = { vrRoot: fx.vrRoot, now: NOW, observeAdmission: idle, fetchImpl: net.fetchImpl };
  await runStarfieldVrUpdates({ ...args, action: 'check', provider: 'mutar-openxr' });
  const firstCount = net.requests.length;
  await runStarfieldVrUpdates({ ...args, action: 'automatic' });
  assert.ok(net.requests.slice(firstCount).some(url => url.includes('/Kingmemarley/')));
  const state = { check: { outcome: 'DEFERRED', attemptedAtUtc: NOW.toISOString(), gameIdentity: HASH } };
  assert.equal(automaticUpdateCheckDue(state, new Date(NOW.getTime() + 60000)), false);
  assert.equal(automaticUpdateCheckDue(state, new Date(NOW.getTime() + 5 * 60000)), true);
});

test('a changed game invalidates a successful check once and its failures then honor retry backoff', async t => {
  const fx = await fixture(t); const net = transport();
  const args = { action: 'automatic', provider: 'starfield2vr', vrRoot: fx.vrRoot, now: NOW, observeAdmission: idle };
  await runStarfieldVrUpdates({ ...args, fetchImpl: net.fetchImpl });
  const changed = JSON.parse(await readFile(fx.manifestPath, 'utf8'));
  changed.gameExecutableSha256 = 'c'.repeat(64);
  await writeFile(fx.manifestPath, JSON.stringify(changed));
  const failing = transport({ failProvider: 'starfield2vr' });
  await runStarfieldVrUpdates({ ...args, fetchImpl: failing.fetchImpl });
  assert.equal(failing.requests.length, 1);
  await runStarfieldVrUpdates({ ...args, now: new Date(NOW.getTime() + 60000), fetchImpl: failing.fetchImpl });
  assert.equal(failing.requests.length, 1);
  await runStarfieldVrUpdates({ ...args, now: new Date(NOW.getTime() + 5 * 60000), fetchImpl: failing.fetchImpl });
  assert.equal(failing.requests.length, 2);
});

test('a damaged disposable archive is replaced atomically with verified bytes and orphan temporary files do not block retry', async t => {
  const fx = await fixture(t); const net = transport();
  const destination = path.join(fx.vrRoot, 'providers', 'starfield2vr', 'updates', digest);
  await mkdir(destination, { recursive: true });
  await writeFile(path.join(destination, 'release.zip'), 'interrupted-download');
  await writeFile(path.join(destination, '.release-old-interrupted.tmp'), 'partial');
  const result = await runStarfieldVrUpdates({ action: 'check', provider: 'starfield2vr', vrRoot: fx.vrRoot, now: NOW, observeAdmission: idle, fetchImpl: net.fetchImpl });
  assert.equal(result.providers[1].status, 'STAGED_AWAITING_QUALIFICATION');
  assert.deepEqual(await readFile(path.join(destination, 'release.zip')), archive);
  assert.deepEqual(JSON.parse(await readFile(fx.manifestPath, 'utf8')).providers, fx.manifest.providers);
});

test('native updater ownership excludes another process and is released after an abrupt owner exit', { timeout: 15000 }, async t => {
  const fx = await fixture(t);
  try { await withUpdateLock(fx.vrRoot, async () => {}); }
  catch (error) {
    if (error.code === 'EPERM' && !process.env.CI) { t.skip('Local runtime forbids IPC binding; the hosted Linux and Windows jobs must execute this native proof.'); return; }
    throw error;
  }
  const source = `import { withUpdateLock } from ${JSON.stringify(new URL('./starfield-vr-updates.mjs', import.meta.url).href)};
    await withUpdateLock(process.argv[1], async () => { process.stdout.write('held\\n'); await new Promise(() => {}); });`;
  const child = spawn(process.execPath, ['--input-type=module', '-e', source, fx.vrRoot], { stdio: ['ignore', 'pipe', 'pipe'] });
  t.after(() => { if (child.exitCode === null) child.kill('SIGKILL'); });
  const [chunk] = await once(child.stdout, 'data');
  assert.equal(String(chunk), 'held\n');
  await assert.rejects(withUpdateLock(fx.vrRoot, async () => { throw new Error('must-not-enter'); }), /already-running/);
  const exited = once(child, 'exit'); child.kill('SIGKILL'); await exited;
  let acquired = false;
  await withUpdateLock(fx.vrRoot, async () => { acquired = true; });
  assert.equal(acquired, true);
  assert.equal((await readdir(fx.vrRoot)).some(name => name.endsWith('.lock')), false);
});

test('serialized release/qualification claims cannot authorize promotion, and CLI cannot accept an override', () => {
  const candidate = selectStarfieldVrUpdate('starfield2vr', [release()], { now: NOW }).candidate;
  const manifest = { gameVersion: '1.16.244', distribution: 'steam', gameExecutableSha256: HASH };
  const assessment = assessStarfieldVrUpdatePromotion({ candidate, manifest, qualification: { verdict: 'STARFIELD_VR_PROVIDER_QUALIFIED' }, admission: { gamingIdle: true } });
  assert.equal(assessment.ok, false); assert.ok(assessment.blockers.includes('native-qualification-authority-unproven'));
  for (const argv of [['--action', 'promote'], ['--action', 'check', '--manifest', '/tmp/other'], ['--action', 'check', '--action', 'status'], ['--action', 'check', '--provider', 'vorpx'], ['--action']]) assert.throws(() => parseUpdateArgs(argv));
  assert.deepEqual(parseUpdateArgs(['--action', 'check', '--provider', 'starfield2vr']), { action: 'check', provider: 'starfield2vr' });
  assert.equal(projectStarfieldVrUpdates(null, { now: NOW }).providers[1].status, 'PROFILE_NOT_COMMISSIONED');
});
