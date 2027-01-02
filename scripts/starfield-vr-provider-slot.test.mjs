import { starfield2VrQualificationBlockers } from '../shared/agents/starfieldVrLaunchPolicy.mjs';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { copyFile, lstat, mkdtemp, mkdir, readFile, readdir, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  STARFIELD_VR_PROVIDER_SLOT_DRY_RUN,
  STARFIELD_VR_PROVIDER_SLOT_READY,
  applyProviderSlot as applySlot,
  recoverProviderSlot as recoverSlot,
  rollbackProviderSlot as rollbackSlot,
  buildProviderSlotPlan,
  sha256File,
} from './starfield-vr-provider-slot.mjs';
import {
  STARFIELD2VR_TITLE_SCREEN_ADAPTER_SOURCE_PATH,
  STARFIELD2VR_TITLE_SCREEN_ADMISSION_SCHEMA,
  STARFIELD2VR_TITLE_SCREEN_ADMISSION_VERDICT,
  STARFIELD2VR_TITLE_SCREEN_HOST_BINDING_SCHEMA,
  STARFIELD2VR_TITLE_SCREEN_HOST_BINDING_RECEIPT_PATH,
  STARFIELD2VR_TITLE_SCREEN_PRODUCER_ID,
  STARFIELD2VR_TITLE_SCREEN_PRODUCER_SCHEMA,
  STARFIELD2VR_TITLE_SCREEN_SCOPE,
  createTitleScreenAdapterObservation,
  sha256Canonical,
  titleScreenAdmissionSigningBytes,
} from '../shared/agents/starfield2VrTitleScreenAdmissionV1.mjs';

const providerSlotScript = fileURLToPath(new URL('./starfield-vr-provider-slot.mjs', import.meta.url));

// Deterministic filesystem fixtures use an in-process lock adapter. The actual
// CLI and cross-process OS-lifetime exclusion remain separate mandatory tests;
// restricted environments cannot count this fixture as native mutex proof.
const fixtureOwners = new Set();
async function fixtureLock(gameRoot, operation) {
  if (fixtureOwners.has(gameRoot)) throw new Error('provider-slot-busy');
  fixtureOwners.add(gameRoot);
  try { return await operation(); } finally { fixtureOwners.delete(gameRoot); }
}
const fixtureAdapters = { lockOperation: fixtureLock };
const applyProviderSlot = (options, adapters = {}) => applySlot(options, { ...fixtureAdapters, ...adapters });
const recoverProviderSlot = (options, adapters = {}) => recoverSlot(options, { ...fixtureAdapters, ...adapters });
const rollbackProviderSlot = (options, adapters = {}) => rollbackSlot(options, { ...fixtureAdapters, ...adapters });

async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'starfield-provider-slot-'));
  const vr = path.join(root, 'vr');
  const providers = path.join(vr, 'providers');
  const game = path.join(root, 'game');
  const vorpx = path.join(providers, 'vorpx');
  const mutar = path.join(providers, 'mutar-openxr', 'v2.0.1.Public');
  await Promise.all([
    mkdir(vorpx, { recursive: true }),
    mkdir(mutar, { recursive: true }),
    mkdir(game, { recursive: true }),
  ]);

  const vorpxDxgi = path.join(vorpx, 'dxgi.dll');
  const mutarDxgi = path.join(mutar, 'dxgi.dll');
  const mutarLoader = path.join(mutar, 'openxr_loader.dll');
  const liveDxgi = path.join(game, 'dxgi.dll');
  const liveLoader = path.join(game, 'openxr_loader.dll');
  const gameExecutable = path.join(game, 'Starfield.exe');

  await writeFile(vorpxDxgi, 'vorpx-driver');
  await writeFile(mutarDxgi, 'mutar-driver');
  await writeFile(mutarLoader, 'mutar-openxr-loader');
  await writeFile(liveDxgi, 'vorpx-driver');
  await writeFile(liveLoader, 'old-loader');
  await writeFile(gameExecutable, 'starfield-executable');

  const vorpxHash = await sha256File(vorpxDxgi);
  const mutarHash = await sha256File(mutarDxgi);
  const loaderHash = await sha256File(mutarLoader);
  const gameExecutableHash = await sha256File(gameExecutable);
  const manifestPath = path.join(vr, 'starfield-vr-provider-cache.json');
  const manifest = {
    schemaVersion: 'stephanos.starfield-vr-provider-cache.v1',
    gameRoot: game,
    gameExecutablePath: gameExecutable,
    gameExecutableSha256: gameExecutableHash,
    liveSlotPath: liveDxgi,
    providers: {
      vorpx: {
        status: 'verified-source',
        version: '25.1.5.0',
        files: [
          { role: 'injection-proxy', path: vorpxDxgi, sha256: vorpxHash },
        ],
      },
      'mutar-openxr': {
        status: 'experimental-source',
        version: 'v2.0.1.Public',
        files: [
          { role: 'injection-proxy', path: mutarDxgi, sha256: mutarHash },
          { role: 'openxr-loader', path: mutarLoader, sha256: loaderHash },
        ],
      },
    },
  };
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2));

  return {
    root,
    vr,
    providers,
    game,
    manifest,
    manifestPath,
    vorpxDxgi,
    mutarDxgi,
    mutarLoader,
    liveDxgi,
    liveLoader,
    gameExecutable,
    gameExecutableHash,
    vorpxHash,
    mutarHash,
    loaderHash,
  };
}

test('CLI entry emits a ready receipt when invoked through the platform Node executable', async () => {
  const fx = await fixture();
  const result = spawnSync(process.execPath, [
    providerSlotScript,
    '--manifest', fx.manifestPath,
    '--provider', 'mutar-openxr',
    '--apply',
  ], { encoding: 'utf8' });

  assert.equal(result.status, 0, result.stderr);
  assert.ok(result.stdout.trim(), 'CLI entry must emit its JSON result');
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.ok, true);
  assert.equal(payload.verdict, STARFIELD_VR_PROVIDER_SLOT_READY);
  assert.equal(payload.provider, 'mutar-openxr');
  assert.equal(await sha256File(fx.liveDxgi), fx.mutarHash);
  assert.equal(await sha256File(fx.liveLoader), fx.loaderHash);
});

test('dry-run reports required provider changes without mutating Starfield files', async () => {
  const fx = await fixture();
  const beforeDxgi = await sha256File(fx.liveDxgi);
  const beforeLoader = await sha256File(fx.liveLoader);

  const result = await applyProviderSlot({
    manifestPath: fx.manifestPath,
    provider: 'mutar-openxr',
    apply: false,
  });

  assert.equal(result.ok, true);
  assert.equal(result.verdict, STARFIELD_VR_PROVIDER_SLOT_DRY_RUN);
  assert.equal(result.applied, false);
  assert.equal(result.changesRequired, 2);
  assert.equal(await sha256File(fx.liveDxgi), beforeDxgi);
  assert.equal(await sha256File(fx.liveLoader), beforeLoader);
  assert.match(await readFile(result.receiptPath, 'utf8'), /STARFIELD_VR_PROVIDER_SLOT_DRY_RUN/);
});

test('apply switches the exact Mutar provider files and is idempotent', async () => {
  const fx = await fixture();

  const first = await applyProviderSlot({
    manifestPath: fx.manifestPath,
    provider: 'mutar-openxr',
    apply: true,
  });
  assert.equal(first.verdict, STARFIELD_VR_PROVIDER_SLOT_READY);
  assert.equal(first.changed, true);
  assert.equal(await sha256File(fx.liveDxgi), fx.mutarHash);
  assert.equal(await sha256File(fx.liveLoader), fx.loaderHash);

  const second = await applyProviderSlot({
    manifestPath: fx.manifestPath,
    provider: 'mutar-openxr',
    apply: true,
  });
  assert.equal(second.verdict, STARFIELD_VR_PROVIDER_SLOT_READY);
  assert.equal(second.changed, false);
});

test('apply can return the injection slot to the verified VorpX driver', async () => {
  const fx = await fixture();
  await applyProviderSlot({ manifestPath: fx.manifestPath, provider: 'mutar-openxr', apply: true });
  const result = await applyProviderSlot({ manifestPath: fx.manifestPath, provider: 'vorpx', apply: true });

  assert.equal(result.verdict, STARFIELD_VR_PROVIDER_SLOT_READY);
  assert.equal(await sha256File(fx.liveDxgi), fx.vorpxHash);
  assert.equal(await sha256File(fx.liveLoader), fx.loaderHash);
});

test('source files outside the Stephanos provider cache are rejected', async () => {
  const fx = await fixture();
  const outside = path.join(fx.root, 'outside.dll');
  await writeFile(outside, 'outside');
  fx.manifest.providers.vorpx.files[0].path = outside;
  fx.manifest.providers.vorpx.files[0].sha256 = await sha256File(outside);
  await writeFile(fx.manifestPath, JSON.stringify(fx.manifest, null, 2));

  await assert.rejects(
    () => buildProviderSlotPlan({ manifestPath: fx.manifestPath, provider: 'vorpx' }),
    /provider-source-outside-cache/,
  );
});

test('bad source hashes and unsupported providers fail closed', async () => {
  const fx = await fixture();
  fx.manifest.providers.vorpx.files[0].sha256 = '0'.repeat(64);
  await writeFile(fx.manifestPath, JSON.stringify(fx.manifest, null, 2));

  await assert.rejects(
    () => buildProviderSlotPlan({ manifestPath: fx.manifestPath, provider: 'vorpx' }),
    /provider-source-hash-mismatch/,
  );
  await assert.rejects(
    () => buildProviderSlotPlan({ manifestPath: fx.manifestPath, provider: 'hybrid' }),
    /provider-not-allowlisted/,
  );
});

test('manifest game root is bound to exact Starfield executable identity', async () => {
  const fx = await fixture();
  fx.manifest.gameExecutableSha256 = '0'.repeat(64);
  await writeFile(fx.manifestPath, JSON.stringify(fx.manifest, null, 2));

  await assert.rejects(
    () => buildProviderSlotPlan({ manifestPath: fx.manifestPath, provider: 'vorpx' }),
    /game-executable-hash-mismatch/,
  );

  fx.manifest.gameExecutableSha256 = fx.gameExecutableHash;
  fx.manifest.gameExecutablePath = path.join(fx.root, 'elsewhere', 'Starfield.exe');
  await writeFile(fx.manifestPath, JSON.stringify(fx.manifest, null, 2));

  await assert.rejects(
    () => buildProviderSlotPlan({ manifestPath: fx.manifestPath, provider: 'vorpx' }),
    /game-executable-path-not-fixed/,
  );
});

test('directory identity accepts its existing filesystem spelling and binds the resolved path and inode', async t => {
  const fx = await transactionFixture(t);
  const canonical = await realpath(fx.game);
  const info = await lstat(fx.game, { bigint: true });
  const normalize = value => process.platform === 'win32' ? path.resolve(value).toLowerCase() : path.resolve(value);
  const plan = await buildProviderSlotPlan(fx.options);
  assert.equal(plan.gameRootIdentity, info.dev + ':' + info.ino + ':' + normalize(canonical));
  const resolvedManifest = { ...fx.manifest, gameRoot: canonical,
    gameExecutablePath: path.join(canonical, 'Starfield.exe'), liveSlotPath: path.join(canonical, 'dxgi.dll') };
  await writeFile(fx.manifestPath, JSON.stringify(resolvedManifest));
  const resolvedPlan = await buildProviderSlotPlan(fx.options);
  assert.equal(resolvedPlan.gameRootIdentity, plan.gameRootIdentity);
  t.diagnostic(JSON.stringify({ platform: process.platform,
    gameRootSpellingDiffersFromRealpath: normalize(fx.game) !== normalize(canonical),
    dosShortNameComponentObserved: /(?:^|[\\/])[^\\/]*~[0-9]+(?:[\\/]|$)/.test(fx.game) }));
});

test('authoritative receipt failure rolls provider mutation back before backups are discarded', async () => {
  const fx = await fixture();
  const beforeDxgi = await sha256File(fx.liveDxgi);
  const beforeLoader = await sha256File(fx.liveLoader);
  const currentReceiptPath = path.join(fx.vr, 'starfield-vr-provider-slot-current.json');
  await mkdir(currentReceiptPath);

  await assert.rejects(
    () => applyProviderSlot({
      manifestPath: fx.manifestPath,
      provider: 'mutar-openxr',
      apply: true,
    }),
  );

  assert.equal(await sha256File(fx.liveDxgi), beforeDxgi);
  assert.equal(await sha256File(fx.liveLoader), beforeLoader);
  await assert.rejects(() => readFile(fx.liveDxgi + '.stephanos-backup'));
  await assert.rejects(() => readFile(fx.liveLoader + '.stephanos-backup'));
});

test('manifest cannot redirect the live slot away from Starfield dxgi.dll', async () => {
  const fx = await fixture();
  fx.manifest.liveSlotPath = path.join(fx.game, 'other.dll');
  await writeFile(fx.manifestPath, JSON.stringify(fx.manifest, null, 2));

  await assert.rejects(
    () => buildProviderSlotPlan({ manifestPath: fx.manifestPath, provider: 'vorpx' }),
    /live-slot-path-not-fixed/,
  );
});

async function addQualifiedStarfield2Vr(fx) {
  const root = path.join(fx.providers, 'starfield2vr', 'v1.3.0');
  await mkdir(root, { recursive: true });
  const files = [];
  for (const [role, name, content] of [
    ['injection-proxy', 'dxgi.dll', 'starfield2vr-driver'],
    ['openxr-loader', 'openxr_loader.dll', 'starfield2vr-loader'],
  ]) {
    const filePath = path.join(root, name);
    await writeFile(filePath, content);
    files.push({ role, path: filePath, sha256: await sha256File(filePath) });
  }
  const provider = {
    repository: 'Kingmemarley/Starfield2VR', status: 'verified-source', version: 'v1.3.0',
    candidateDigest: 'd'.repeat(64), files,
    qualification: {
      schemaVersion: 'stephanos.starfield-vr-provider-qualification.v1',
      verdict: 'STARFIELD_VR_PROVIDER_QUALIFIED', provider: 'starfield2vr',
      repository: 'Kingmemarley/Starfield2VR', version: 'v1.3.0', candidateDigest: 'd'.repeat(64),
      gameExecutableSha256: fx.gameExecutableHash, gameVersion: '1.16.244', distribution: 'steam',
      openxrRuntime: 'meta', transport: 'meta-air-link',
      files: files.map(({ role, sha256 }) => ({ role, sha256 })),
      checks: { compatibility: true, dependencies: true, localPatches: true, startup: true, saveLoad: true, rollback: true },
      verifiedAtUtc: '2026-12-01T10:00:00Z', evidencePacketSha256: 'e'.repeat(64),
    },
  };
  fx.manifest.gameVersion = '1.16.244';
  fx.manifest.distribution = 'steam';
  fx.manifest.providers.starfield2vr = provider;
  await writeFile(fx.manifestPath, JSON.stringify(fx.manifest));
  return provider;
}

async function addTitleScreenAdmission(fx, provider) {
  const keys = generateKeyPairSync('ed25519');
  const publicKeyPem = keys.publicKey.export({ format: 'pem', type: 'spki' }).toString().trim();
  const trustedProducer = {
    schemaVersion: STARFIELD2VR_TITLE_SCREEN_PRODUCER_SCHEMA,
    producerId: STARFIELD2VR_TITLE_SCREEN_PRODUCER_ID,
    keyId: 'provider-slot-fixture-key-v1',
    publicKeyPem,
    publicKeySha256: createHash('sha256').update(publicKeyPem).digest('hex'),
  };
  provider.archiveSha256 = provider.candidateDigest;
  provider.titleScreenAdmissionProducer = trustedProducer;
  const hostPayload = {
    schemaVersion: STARFIELD2VR_TITLE_SCREEN_HOST_BINDING_SCHEMA,
    source: 'fixed-native-process-adapter',
    hostId: 'provider-slot-fixture-host',
    sessionId: 'provider-slot-fixture-session',
    receiptPath: STARFIELD2VR_TITLE_SCREEN_HOST_BINDING_RECEIPT_PATH,
    containment: 'title-screen-only',
    saveLoadIsolation: 'blocked',
    steamCloudIsolation: 'blocked',
    observed: true,
  };
  const hostBinding = { ...hostPayload, receiptSha256: sha256Canonical(hostPayload) };
  const attemptId = randomUUID().replaceAll('-', '');
  const issuedAtUtc = new Date(Date.now() - 30_000).toISOString();
  const expiresAtUtc = new Date(Date.now() + 4 * 60_000).toISOString();
  const approvalPayload = {
    decisionId: 'provider-slot-fixture-title-screen-attempt-1',
    scope: STARFIELD2VR_TITLE_SCREEN_SCOPE,
    attemptId,
    approvedAtUtc: issuedAtUtc,
    approved: true,
  };
  const admission = {
    schemaVersion: STARFIELD2VR_TITLE_SCREEN_ADMISSION_SCHEMA,
    verdict: STARFIELD2VR_TITLE_SCREEN_ADMISSION_VERDICT,
    scope: STARFIELD2VR_TITLE_SCREEN_SCOPE,
    provider: 'starfield2vr',
    attemptId,
    attemptNumber: 1,
    consumed: false,
    issuedAtUtc,
    expiresAtUtc,
    operatorApproval: {
      schemaVersion: `${STARFIELD2VR_TITLE_SCREEN_ADMISSION_SCHEMA}.approval`,
      ...approvalPayload,
      approvalSha256: sha256Canonical(approvalPayload),
    },
    producer: { ...trustedProducer, signatureBase64: '' },
    candidate: {
      repository: provider.repository,
      version: provider.version,
      candidateDigest: provider.candidateDigest,
      archiveSha256: provider.archiveSha256,
      files: provider.files,
    },
    game: {
      installationRoot: fx.game,
      executablePath: fx.gameExecutable,
      executableSha256: fx.gameExecutableHash,
      version: fx.manifest.gameVersion,
      distribution: fx.manifest.distribution,
      steamAppId: '1716740',
    },
    isolation: {
      saveLoad: { mode: 'blocked', observed: true, source: 'fixed-native-process-adapter', evidenceSha256: 'a'.repeat(64) },
      steamCloud: { mode: 'blocked', observed: true, source: 'fixed-native-process-adapter', evidenceSha256: 'b'.repeat(64) },
    },
    rollback: {
      required: true,
      providerPreference: { preserved: true, sha256: 'c'.repeat(64) },
      slot: { restoreRequired: true, restoreAfter: 'title-screen-exit', previousReceiptSha256: await sha256File(path.join(fx.vr, 'starfield-vr-provider-slot-current.json')) },
    },
    hostBinding,
  };
  const adapterSourcePath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'windows', 'starfield2vr-title-screen-adapter.ps1');
  admission.adapter = createTitleScreenAdapterObservation({
    sourceSha256: await sha256File(adapterSourcePath),
    hostId: hostBinding.hostId,
    sessionId: hostBinding.sessionId,
    attemptId,
    phase: 'prelaunch',
    observedAtUtc: new Date(Date.now() - 10_000).toISOString(),
    observation: {
      saveLoadIsolation: 'blocked',
      steamCloudIsolation: 'blocked',
      providerPreferencePreserved: true,
      rollbackReady: true,
      hostBinding,
      process: null,
    },
  });
  admission.producer.signatureBase64 = sign(null, titleScreenAdmissionSigningBytes(admission), keys.privateKey).toString('base64');
  const admissionPath = path.join(fx.vr, 'starfield2vr-title-screen-admission.json');
  await writeFile(path.join(fx.vr, STARFIELD2VR_TITLE_SCREEN_HOST_BINDING_RECEIPT_PATH.replaceAll('/', path.sep)), JSON.stringify(hostBinding, null, 2));
  await writeFile(admissionPath, JSON.stringify(admission, null, 2));
  await writeFile(fx.manifestPath, JSON.stringify(fx.manifest, null, 2));
  return { admissionPath };
}

test('title-screen rollback binds the committed transaction and still restores MutaR after admission expires', async t => {
  const fx = await fixture();
  await applyProviderSlot({ manifestPath: fx.manifestPath, provider: 'mutar-openxr', apply: true });
  const provider = await addQualifiedStarfield2Vr(fx);
  const admission = await addTitleScreenAdmission(fx, provider);
  const options = {
    manifestPath: fx.manifestPath,
    provider: 'starfield2vr',
    apply: true,
    titleScreenOnly: true,
    admissionPath: admission.admissionPath,
  };
  const fromJournal = path.join(fx.vr, 'starfield-vr-provider-slot-current.json');
  const approvedRaw = await readFile(fromJournal,'utf8');
  await writeFile(fromJournal,approvedRaw + '\n');
  await assert.rejects(() => applyProviderSlot(options), /title-screen-previous-receipt-mismatch/);
  assert.equal(await sha256File(fx.liveDxgi), fx.mutarHash);
  await writeFile(fromJournal,approvedRaw);
  const beforeLoader = await sha256File(fx.liveLoader);
  const applied = await applyProviderSlot(options);
  assert.equal(applied.ok, true);
  assert.equal(applied.verdict, STARFIELD_VR_PROVIDER_SLOT_READY);
  assert.equal(applied.changed, true);
  assert.equal(await sha256File(fx.liveDxgi), fx.manifest.providers.starfield2vr.files[0].sha256);
  const current = JSON.parse(await readFile(path.join(fx.vr, 'starfield-vr-provider-slot-current.json'), 'utf8'));
  assert.equal(current.scope, STARFIELD2VR_TITLE_SCREEN_SCOPE);
  assert.equal(current.transaction.scope, STARFIELD2VR_TITLE_SCREEN_SCOPE);
  assert.equal(applied.transactionId, current.transaction.id);
  const mutarOptions = { manifestPath: fx.manifestPath, provider: 'mutar-openxr', apply: true };
  await assert.rejects(() => applyProviderSlot(mutarOptions), /title-admission-mismatch/);
  await assert.rejects(() => applyProviderSlot(options), /title-screen-attempt-already-used/);
  await assert.rejects(() => rollbackProviderSlot(options), /title-rollback-exact-transaction-required/);
  await assert.rejects(() => rollbackProviderSlot({ ...options, expectedTransactionId: randomUUID() }), /title-admission-mismatch/);
  assert.equal(await sha256File(fx.liveDxgi), fx.manifest.providers.starfield2vr.files[0].sha256);
  const installedTitleImage = await readFile(fx.liveDxgi);
  await writeFile(fx.liveDxgi, 'foreign competing slot bytes');
  await assert.rejects(() => rollbackProviderSlot({ ...options, expectedTransactionId: applied.transactionId }), /provider-slot-live-hash-mismatch/);
  assert.equal(await readFile(fx.liveDxgi, 'utf8'), 'foreign competing slot bytes');
  const retained = JSON.parse(await readFile(path.join(fx.vr, 'starfield-vr-provider-slot-current.json'), 'utf8'));
  assert.equal(retained.transaction.state, 'COMMITTED');
  await writeFile(fx.liveDxgi, installedTitleImage);
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 60 * 60 * 1000 });
  await assert.rejects(() => applyProviderSlot(options), /title-admission-window-invalid/);
  const restored = await rollbackProviderSlot({ ...options, expectedTransactionId: applied.transactionId });
  assert.equal(restored.transactionId, applied.transactionId);
  assert.equal(restored.ok, true);
  assert.equal(restored.verdict, 'STARFIELD_VR_PROVIDER_SLOT_RESTORED');
  assert.equal(restored.restoredProvider, 'mutar-openxr');
  assert.equal(await sha256File(fx.liveDxgi), fx.mutarHash);
  assert.equal(await sha256File(fx.liveLoader), beforeLoader);
  const verifiedPrior = await readFile(fx.liveDxgi);
  await writeFile(fx.liveDxgi, 'wrong bytes after recorded restoration');
  await assert.rejects(() => applyProviderSlot(mutarOptions), /provider-slot-live-hash-mismatch/);
  await writeFile(fx.liveDxgi, verifiedPrior);
  const resumed = await applyProviderSlot(mutarOptions);
  assert.equal(resumed.verdict, STARFIELD_VR_PROVIDER_SLOT_READY);
  assert.equal(resumed.changed, false);
});

test('self-consistent Starfield2VR JSON cannot write DLLs without an authenticated native qualification route', async () => {
  const fx = await fixture();
  const provider = await addQualifiedStarfield2Vr(fx);
  provider.qualification.nativeAuthorityVerified = true;
  await writeFile(fx.manifestPath, JSON.stringify(fx.manifest));
  const beforeDxgi = await sha256File(fx.liveDxgi);
  const beforeLoader = await sha256File(fx.liveLoader);
  await assert.rejects(() => applyProviderSlot({ manifestPath: fx.manifestPath, provider: 'starfield2vr', apply: true }), /starfield2vr-native-qualification-unavailable/);
  assert.equal(await sha256File(fx.liveDxgi), beforeDxgi);
  assert.equal(await sha256File(fx.liveLoader), beforeLoader);
  assert.equal(await sha256File(fx.mutarDxgi), fx.mutarHash);
  const child = spawnSync(process.execPath, [providerSlotScript, '--manifest', fx.manifestPath, '--provider', 'starfield2vr', '--apply'], { encoding: 'utf8' });
  assert.notEqual(child.status, 0);
  assert.match(child.stdout + child.stderr, /starfield2vr-native-qualification-unavailable/);
  for (const action of ['--recover', '--rollback']) {
    const held = spawnSync(process.execPath, [providerSlotScript, '--manifest', fx.manifestPath,
      '--provider', 'starfield2vr', action, '--apply'], { encoding: 'utf8' });
    assert.equal(held.status, 2);
    assert.match(held.stderr, /starfield2vr-native-qualification-unavailable/);
  }
  assert.equal(await sha256File(fx.liveDxgi), beforeDxgi);
  await applyProviderSlot({ manifestPath: fx.manifestPath, provider: 'mutar-openxr', apply: true });
  assert.equal(await sha256File(fx.liveDxgi), fx.mutarHash);
});

test('downloaded or mismatched Starfield2VR candidates cannot enter the live slot', async () => {
  for (const change of [
    (spec) => { spec.status = 'STAGED_AWAITING_QUALIFICATION'; },
    (spec) => { delete spec.qualification; },
    (spec) => { spec.qualification.checks.saveLoad = false; },
    (spec) => { spec.qualification.gameExecutableSha256 = '0'.repeat(64); },
    (spec) => { spec.qualification.files[0].sha256 = '0'.repeat(64); },
    (spec) => { spec.repository = 'mutars/starfield2vr'; },
  ]) {
    const fx = await fixture();
    const spec = await addQualifiedStarfield2Vr(fx);
    change(spec);
    await writeFile(fx.manifestPath, JSON.stringify(fx.manifest));
    const before = await sha256File(fx.liveDxgi);
    await assert.rejects(() => applyProviderSlot({ manifestPath: fx.manifestPath, provider: 'starfield2vr', apply: true }), /starfield2vr-/);
    assert.equal(await sha256File(fx.liveDxgi), before);
  }
});

const fixtureChild = String.raw`
  const source = await import(process.argv[1]);
  const options = JSON.parse(process.argv[2]);
  const action = process.argv[3], stopAt = process.argv[4];
  const operation = action === 'recover' ? source.recoverProviderSlot
    : action === 'rollback' ? source.rollbackProviderSlot : source.applyProviderSlot;
  try {
    const result = await operation(options, {
      // Isolates the real filesystem/process-death experiment from the separate
      // mandatory OS-lock tests. This adapter is never exposed by the CLI.
      lockOperation: async (_root, run) => run(),
      checkpoint: async phase => {
        if (phase !== stopAt) return;
        process.send({ checkpoint: phase });
        await new Promise(() => { setInterval(() => {}, 1000); });
      },
    });
    process.send({ done: result });
  } catch (error) { process.send({ error: String(error.message) }); process.exitCode = 1; }
  process.disconnect();
`;

async function processAtCheckpoint(t, fx, checkpoint, operation = 'select') {
  const child = spawn(process.execPath, ['--input-type=module', '-e', fixtureChild,
    new URL('./starfield-vr-provider-slot.mjs', import.meta.url).href,
    JSON.stringify({ manifestPath: fx.manifestPath, provider: 'mutar-openxr', apply: true }),
    operation, checkpoint], { stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
  t.after(() => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('transaction-checkpoint-timeout:' + checkpoint)), 10000);
    const finish = (error) => { clearTimeout(timer); error ? reject(error) : resolve(); };
    child.once('error', finish);
    child.once('exit', code => finish(new Error('transaction-child-exited-before-checkpoint:' + code)));
    child.once('message', message => message.checkpoint === checkpoint ? finish()
      : finish(new Error(JSON.stringify(message))));
  });
  return child;
}

async function terminate(child) {
  const exited = once(child, 'exit');
  assert.equal(child.kill('SIGKILL'), true);
  await exited;
}

async function transactionFixture(t) {
  const fx = await fixture();
  t.after(() => rm(fx.root, { recursive: true, force: true }));
  fx.beforeDxgi = await sha256File(fx.liveDxgi);
  fx.beforeLoader = await sha256File(fx.liveLoader);
  fx.currentPath = path.join(fx.vr, 'starfield-vr-provider-slot-current.json');
  fx.options = { manifestPath: fx.manifestPath, provider: 'mutar-openxr', apply: true };
  fx.preserved = hash => path.join(fx.providers, 'mutar-openxr', 'slot-backups', hash + '.dll');
  return fx;
}

async function assertOriginalImages(fx) {
  assert.equal(await sha256File(fx.liveDxgi), fx.beforeDxgi);
  assert.equal(await sha256File(fx.liveLoader), fx.beforeLoader);
  assert.equal(await sha256File(fx.preserved(fx.beforeDxgi)), fx.beforeDxgi);
  assert.equal(await sha256File(fx.preserved(fx.beforeLoader)), fx.beforeLoader);
}

for (const phase of ['prepared', 'backup-ready:injection-proxy', 'backup-published:injection-proxy',
  'backed-up:injection-proxy', 'install-ready:injection-proxy', 'installed:injection-proxy',
  'backup-ready:openxr-loader', 'backup-published:openxr-loader', 'backed-up:openxr-loader',
  'install-ready:openxr-loader', 'installed:openxr-loader']) {
  test('abrupt process death at ' + phase + ' restores both original images from the durable receipt', async t => {
    const fx = await transactionFixture(t);
    const child = await processAtCheckpoint(t, fx, phase);
    const journal = JSON.parse(await readFile(fx.currentPath, 'utf8'));
    assert.equal(journal.transaction.state, 'PREPARED');
    assert.equal(journal.verdict, 'STARFIELD_VR_PROVIDER_SLOT_PENDING');
    await terminate(child);
    const recovered = await recoverProviderSlot(fx.options);
    assert.equal(recovered.verdict, 'STARFIELD_VR_PROVIDER_SLOT_RECOVERED');
    assert.equal(recovered.nativeQualificationProven, false);
    await assertOriginalImages(fx);
    assert.equal(JSON.parse(await readFile(fx.currentPath, 'utf8')).transaction.state, 'ROLLED_BACK');
    assert.equal((await readdir(fx.game)).some(name => /stephanos-(?:backup|next|restore)/.test(name)), false);
    const again = await recoverProviderSlot(fx.options);
    assert.equal(again.recovered, false);
    await assertOriginalImages(fx);
  });
}

test('process death after the committed receipt retains the new slot and its previous images', async t => {
  const fx = await transactionFixture(t);
  const child = await processAtCheckpoint(t, fx, 'committed');
  await terminate(child);
  assert.equal(JSON.parse(await readFile(fx.currentPath, 'utf8')).transaction.state, 'COMMITTED');
  const result = await recoverProviderSlot(fx.options);
  assert.equal(result.recovered, false);
  assert.equal(await sha256File(fx.liveDxgi), fx.mutarHash);
  assert.equal(await sha256File(fx.liveLoader), fx.loaderHash);
  assert.equal(await sha256File(fx.preserved(fx.beforeDxgi)), fx.beforeDxgi);
  assert.equal(await sha256File(fx.preserved(fx.beforeLoader)), fx.beforeLoader);
  const restored = await rollbackProviderSlot(fx.options);
  assert.equal(restored.verdict, 'STARFIELD_VR_PROVIDER_SLOT_RESTORED');
  assert.equal(restored.restoredProvider, '', 'An unobserved previous provider is not invented.');
  assert.equal(restored.nativeQualificationProven, false);
  await assertOriginalImages(fx);
});

for (const phase of ['restore-prepared', 'restore-staged:injection-proxy', 'restore-vacated:injection-proxy',
  'restore-ready:injection-proxy', 'restored:injection-proxy', 'restore-staged:openxr-loader',
  'restore-vacated:openxr-loader', 'restore-ready:openxr-loader', 'restored:openxr-loader', 'restore-committed']) {
  test('a second abrupt death at ' + phase + ' cannot discard the preserved restore target', async t => {
    const fx = await transactionFixture(t);
    await applyProviderSlot(fx.options);
    const child = await processAtCheckpoint(t, fx, phase, 'rollback');
    await terminate(child);
    await recoverProviderSlot(fx.options);
    await assertOriginalImages(fx);
    assert.equal(JSON.parse(await readFile(fx.currentPath, 'utf8')).transaction.state, 'ROLLED_BACK');
  });
}

test('an admitted later apply recovers an incomplete transaction before selecting its provider', async t => {
  const fx = await transactionFixture(t);
  const child = await processAtCheckpoint(t, fx, 'installed:injection-proxy');
  await terminate(child);
  const result = await applyProviderSlot({ ...fx.options, provider: 'vorpx' });
  assert.equal(result.recovered, true);
  assert.equal(result.verdict, STARFIELD_VR_PROVIDER_SLOT_READY);
  await assertOriginalImages(fx);
});

test('dry-run never changes a pending transaction or overwrites the last committed restore reference', async t => {
  const fx = await transactionFixture(t);
  const child = await processAtCheckpoint(t, fx, 'installed:injection-proxy');
  await terminate(child);
  const pending = await readFile(fx.currentPath, 'utf8');
  const live = await readFile(fx.liveDxgi);
  await assert.rejects(applyProviderSlot({ ...fx.options, apply: false }), /recovery-required/);
  assert.equal(await readFile(fx.currentPath, 'utf8'), pending);
  assert.deepEqual(await readFile(fx.liveDxgi), live);
  await recoverProviderSlot(fx.options);
  await applyProviderSlot(fx.options);
  const committed = await readFile(fx.currentPath, 'utf8');
  const result = await applyProviderSlot({ ...fx.options, provider: 'vorpx', apply: false });
  assert.equal(result.verdict, STARFIELD_VR_PROVIDER_SLOT_DRY_RUN);
  assert.equal(await readFile(fx.currentPath, 'utf8'), committed);
  await rollbackProviderSlot(fx.options);
  await assertOriginalImages(fx);
});

test('previous-version file restoration preserves the earlier observed version identity without claiming qualification', async t => {
  const fx = await transactionFixture(t);
  await applyProviderSlot(fx.options);
  const priorDxgi = fx.mutarHash, priorLoader = fx.loaderHash;
  const nextRoot = path.join(fx.providers, 'mutar-openxr', 'fixture-next');
  await mkdir(nextRoot);
  const files = [];
  for (const [role, name] of [['injection-proxy', 'dxgi.dll'], ['openxr-loader', 'openxr_loader.dll']]) {
    const filePath = path.join(nextRoot, name);
    await writeFile(filePath, 'fixture-next:' + name);
    files.push({ role, path: filePath, sha256: await sha256File(filePath) });
  }
  fx.manifest.providers['mutar-openxr'] = { status: 'experimental-source', version: 'fixture-next', files };
  await writeFile(fx.manifestPath, JSON.stringify(fx.manifest));
  await applyProviderSlot(fx.options);
  const restored = await rollbackProviderSlot(fx.options);
  assert.equal(restored.restoredProvider, 'mutar-openxr');
  assert.equal(restored.restoredProviderVersion, 'v2.0.1.Public');
  assert.equal(restored.nativeQualificationProven, false);
  assert.equal(restored.packagePointerRestored, false);
  assert.equal(restored.launchAllowed, false);
  assert.equal(await sha256File(fx.liveDxgi), priorDxgi);
  assert.equal(await sha256File(fx.liveLoader), priorLoader);
  // This primitive restores the slot images. The native promotion owner still
  // owns the canonical active package/profile pointer and game/save proof.
  assert.equal(JSON.parse(await readFile(fx.manifestPath, 'utf8')).providers['mutar-openxr'].version, 'fixture-next');
  await rollbackProviderSlot(fx.options);
  assert.equal(await sha256File(fx.liveDxgi), priorDxgi);
});

test('an absent pre-transaction loader is restored to absence without deleting other files', async t => {
  const fx = await transactionFixture(t);
  await rm(fx.liveLoader);
  const sentinel = path.join(fx.game, 'unrelated.dll');
  await writeFile(sentinel, 'keep');
  await applyProviderSlot(fx.options);
  await rollbackProviderSlot(fx.options);
  await assert.rejects(readFile(fx.liveLoader), { code: 'ENOENT' });
  assert.equal(await sha256File(fx.liveDxgi), fx.beforeDxgi);
  assert.equal(await readFile(sentinel, 'utf8'), 'keep');
});

test('a tampered preserved image fails before any recovery mutation and keeps remaining evidence', async t => {
  const fx = await transactionFixture(t);
  const child = await processAtCheckpoint(t, fx, 'installed:injection-proxy');
  await terminate(child);
  const liveDxgi = await readFile(fx.liveDxgi), liveLoader = await readFile(fx.liveLoader);
  const journal = await readFile(fx.currentPath, 'utf8');
  await writeFile(fx.preserved(fx.beforeLoader), 'tampered');
  await assert.rejects(recoverProviderSlot(fx.options), /preserved-hash-mismatch/);
  assert.deepEqual(await readFile(fx.liveDxgi), liveDxgi);
  assert.deepEqual(await readFile(fx.liveLoader), liveLoader);
  assert.equal(await readFile(fx.currentPath, 'utf8'), journal);
  assert.equal(await sha256File(fx.preserved(fx.beforeDxgi)), fx.beforeDxgi);
});

test('committed cleanup never discards the last surviving backup after cache damage', async t => {
  const fx = await transactionFixture(t);
  const child = await processAtCheckpoint(t, fx, 'committed');
  await terminate(child);
  await rm(fx.preserved(fx.beforeLoader));
  await assert.rejects(recoverProviderSlot(fx.options), /preserved-hash-mismatch/);
  assert.equal(await sha256File(fx.liveDxgi + '.stephanos-backup'), fx.beforeDxgi);
  assert.equal(await sha256File(fx.liveLoader + '.stephanos-backup'), fx.beforeLoader);
  assert.equal(await sha256File(fx.liveDxgi), fx.mutarHash);
  assert.equal(await sha256File(fx.liveLoader), fx.loaderHash);
});

test('rollback and interrupted recovery do not depend on a missing or corrupt proposed package', async t => {
  for (const pending of [false, true]) for (const damage of ['missing', 'corrupt']) {
    const fx = await transactionFixture(t);
    if (pending) {
      const child = await processAtCheckpoint(t, fx, 'installed:injection-proxy');
      await terminate(child);
    } else await applyProviderSlot(fx.options);
    if (damage === 'missing') { await rm(fx.mutarDxgi); await rm(fx.mutarLoader); }
    else { await writeFile(fx.mutarDxgi, 'broken-next-dxgi'); await writeFile(fx.mutarLoader, 'broken-next-loader'); }
    const result = pending ? await recoverProviderSlot(fx.options) : await rollbackProviderSlot(fx.options);
    assert.equal(result.ok, true);
    assert.equal(result.launchAllowed, false);
    await assertOriginalImages(fx);
    assert.equal(JSON.parse(await readFile(fx.currentPath, 'utf8')).transaction.state, 'ROLLED_BACK');
  }
});

test('automatic recovery restores prior images before a broken proposed package fails a fresh selection', async t => {
  const fx = await transactionFixture(t);
  const child = await processAtCheckpoint(t, fx, 'installed:injection-proxy');
  await terminate(child);
  await rm(fx.mutarDxgi);
  await assert.rejects(applyProviderSlot(fx.options), /provider-source-missing/);
  await assertOriginalImages(fx);
  assert.equal(JSON.parse(await readFile(fx.currentPath, 'utf8')).transaction.state, 'ROLLED_BACK');
});

async function gameImage(fx) {
  const result = {};
  for (const name of (await readdir(fx.game)).sort()) result[name] = (await readFile(path.join(fx.game, name))).toString('hex');
  return result;
}

test('replaced journal ownership stops before every next live effect and preserves foreign evidence', async t => {
  for (const boundary of ['prepared', 'backed-up:injection-proxy', 'installed:injection-proxy',
    'backed-up:openxr-loader', 'installed:openxr-loader', 'committed']) {
    const fx = await transactionFixture(t);
    let foreignRaw, atReplacement;
    const phases = [];
    await assert.rejects(applyProviderSlot(fx.options, { checkpoint: async phase => {
      phases.push(phase);
      if (phase !== boundary) return;
      const foreign = JSON.parse(await readFile(fx.currentPath, 'utf8'));
      foreign.transaction.id = randomUUID();
      foreignRaw = JSON.stringify(foreign);
      await writeFile(fx.currentPath, foreignRaw);
      atReplacement = await gameImage(fx);
    } }), /receipt-concurrent-change/);
    assert.deepEqual(await gameImage(fx), atReplacement, 'No live effect may follow foreign journal ownership at ' + boundary);
    assert.equal(await readFile(fx.currentPath, 'utf8'), foreignRaw);
    assert.equal(phases.at(-1), boundary);
    assert.equal(await sha256File(fx.preserved(fx.beforeDxgi)), fx.beforeDxgi);
    assert.equal(await sha256File(fx.preserved(fx.beforeLoader)), fx.beforeLoader);
    if (boundary === 'prepared') {
      assert.equal(await sha256File(fx.liveDxgi), fx.beforeDxgi);
      assert.equal(await sha256File(fx.liveLoader), fx.beforeLoader);
    }
  }
});

test('unchanged transaction id cannot disguise a foreign journal edit during apply or restore', async t => {
  for (const operation of ['apply', 'rollback']) {
    const fx = await transactionFixture(t);
    if (operation === 'rollback') await applyProviderSlot(fx.options);
    let foreignRaw, atReplacement;
    const invoke = operation === 'apply' ? applyProviderSlot : rollbackProviderSlot;
    const boundary = operation === 'apply' ? 'installed:injection-proxy' : 'restored:injection-proxy';
    await assert.rejects(invoke(fx.options, { checkpoint: async phase => {
      if (phase !== boundary) return;
      const foreign = JSON.parse(await readFile(fx.currentPath, 'utf8'));
      foreign.transaction.providerVersion = 'different-owner-record';
      foreignRaw = JSON.stringify(foreign);
      await writeFile(fx.currentPath, foreignRaw);
      atReplacement = await gameImage(fx);
    } }), /receipt-concurrent-change/);
    assert.deepEqual(await gameImage(fx), atReplacement);
    assert.equal(await readFile(fx.currentPath, 'utf8'), foreignRaw);
    assert.equal(await sha256File(fx.preserved(fx.beforeDxgi)), fx.beforeDxgi);
  }
});

test('a changed canonical game context stops restoration before its next file effect', async t => {
  const fx = await transactionFixture(t);
  await applyProviderSlot(fx.options);
  let before;
  await assert.rejects(rollbackProviderSlot(fx.options, { checkpoint: async phase => {
    if (phase !== 'restore-prepared') return;
    fx.manifest.gameExecutableSha256 = 'a'.repeat(64);
    await writeFile(fx.manifestPath, JSON.stringify(fx.manifest));
    before = await gameImage(fx);
  } }), /game-context-concurrent-change/);
  assert.deepEqual(await gameImage(fx), before);
  assert.equal(await sha256File(fx.preserved(fx.beforeDxgi)), fx.beforeDxgi);
  assert.equal(JSON.parse(await readFile(fx.currentPath, 'utf8')).transaction.state, 'RESTORING');
});

test('backup and installation refuse foreign destinations, including files created after the absence check', async t => {
  for (const role of ['injection-proxy', 'openxr-loader']) {
    for (const boundary of ['backup-ready', 'backed-up', 'install-ready']) {
      const fx = await transactionFixture(t);
      const live = role === 'injection-proxy' ? fx.liveDxgi : fx.liveLoader;
      const foreign = boundary === 'backup-ready' ? live + '.stephanos-backup' : live;
      let atReplacement, journal;
      await assert.rejects(applyProviderSlot(fx.options, { checkpoint: async phase => {
        if (phase !== boundary + ':' + role) return;
        await writeFile(foreign, 'foreign-owned-image');
        atReplacement = await gameImage(fx);
        journal = await readFile(fx.currentPath, 'utf8');
      } }), /provider-slot-target-(?:already-present|concurrent-change)/);
      assert.equal(await readFile(foreign, 'utf8'), 'foreign-owned-image');
      assert.deepEqual(await gameImage(fx), atReplacement, 'No write or cleanup may follow the destination conflict.');
      assert.equal(await readFile(fx.currentPath, 'utf8'), journal);
      assert.equal(JSON.parse(journal).transaction.state, 'PREPARED');
      assert.equal(await sha256File(fx.preserved(fx.beforeDxgi)), fx.beforeDxgi);
      assert.equal(await sha256File(fx.preserved(fx.beforeLoader)), fx.beforeLoader);
    }
  }
});

test('restoration refuses a foreign live image before withdrawal and after the slot is vacated', async t => {
  for (const role of ['injection-proxy', 'openxr-loader']) {
    for (const boundary of ['restore-staged', 'restore-vacated', 'restore-ready']) {
      const fx = await transactionFixture(t);
      await applyProviderSlot(fx.options);
      const live = role === 'injection-proxy' ? fx.liveDxgi : fx.liveLoader;
      let atReplacement, journal;
      await assert.rejects(rollbackProviderSlot(fx.options, { checkpoint: async phase => {
        if (phase !== boundary + ':' + role) return;
        await writeFile(live, 'foreign-owned-image');
        atReplacement = await gameImage(fx);
        journal = await readFile(fx.currentPath, 'utf8');
      } }), /(?:recovery-concurrent-change|target-already-present|target-concurrent-change)/);
      assert.equal(await readFile(live, 'utf8'), 'foreign-owned-image');
      assert.deepEqual(await gameImage(fx), atReplacement);
      assert.equal(await readFile(fx.currentPath, 'utf8'), journal);
      assert.equal(JSON.parse(journal).transaction.state, 'RESTORING');
      assert.equal(await sha256File(fx.preserved(fx.beforeDxgi)), fx.beforeDxgi);
      assert.equal(await sha256File(fx.preserved(fx.beforeLoader)), fx.beforeLoader);
    }
  }
});

test('game directory replacement or indirection cannot redirect install, restore, or cleanup effects', async t => {
  for (const operation of ['apply', 'rollback']) {
    const boundaries = operation === 'apply' ? ['backed-up:injection-proxy', 'install-ready:injection-proxy', 'committed']
      : ['restore-staged:injection-proxy', 'restore-vacated:injection-proxy', 'restore-ready:injection-proxy', 'restore-committed'];
    for (const boundary of boundaries) for (const replacement of ['symlink', 'directory']) {
      const fx = await transactionFixture(t);
      if (operation === 'rollback') await applyProviderSlot(fx.options);
      const original = path.join(fx.root, 'original-game');
      const outside = path.join(fx.root, 'outside-game');
      let foreignImage, retainedImage, journal;
      const invoke = operation === 'apply' ? applyProviderSlot : rollbackProviderSlot;
      await assert.rejects(invoke(fx.options, { checkpoint: async phase => {
        if (phase !== boundary) return;
        await mkdir(outside);
        for (const name of await readdir(fx.game)) await copyFile(path.join(fx.game, name), path.join(outside, name));
        await writeFile(path.join(outside, 'dxgi.dll'), 'outside-owned-image');
        await rename(fx.game, original);
        if (replacement === 'symlink') await symlink(outside, fx.game, process.platform === 'win32' ? 'junction' : 'dir');
        else await rename(outside, fx.game);
        foreignImage = await gameImage(fx);
        retainedImage = await gameImage({ game: original });
        journal = await readFile(fx.currentPath, 'utf8');
      } }), /(?:reparse-path-blocked|game-root-concurrent-change)/);
      assert.deepEqual(await gameImage(fx), foreignImage, 'The replacement directory must receive no mutation or cleanup.');
      assert.deepEqual(await gameImage({ game: original }), retainedImage, 'The displaced directory remains untouched.');
      assert.equal(await readFile(fx.currentPath, 'utf8'), journal);
      assert.equal(await sha256File(fx.preserved(fx.beforeDxgi)), fx.beforeDxgi);
      assert.equal(await sha256File(fx.preserved(fx.beforeLoader)), fx.beforeLoader);
    }
  }
});

test('a changed staged image cannot enter the slot after backup or just before publication', async t => {
  for (const boundary of ['backed-up:injection-proxy', 'install-ready:injection-proxy']) {
    const fx = await transactionFixture(t);
    let tampered;
    await assert.rejects(applyProviderSlot(fx.options, { checkpoint: async phase => {
      if (phase !== boundary) return;
      const journal = JSON.parse(await readFile(fx.currentPath, 'utf8'));
      tampered = fx.liveDxgi + '.stephanos-next-' + journal.transaction.id;
      await writeFile(tampered, 'changed-staging-image');
    } }), /provider-slot-staged-image-changed/);
    await assertOriginalImages(fx);
    assert.equal(await readFile(tampered, 'utf8'), 'changed-staging-image', 'Unowned staging bytes are not deleted.');
    assert.equal(JSON.parse(await readFile(fx.currentPath, 'utf8')).transaction.state, 'ROLLED_BACK');
  }
});

test('an unrelated live writer is not overwritten by restart recovery or explicit rollback', async t => {
  const fx = await transactionFixture(t);
  const child = await processAtCheckpoint(t, fx, 'installed:injection-proxy');
  await terminate(child);
  await writeFile(fx.liveDxgi, 'external-writer-owned');
  const journal = await readFile(fx.currentPath, 'utf8');
  await assert.rejects(recoverProviderSlot(fx.options), /recovery-live-conflict/);
  assert.equal(await readFile(fx.liveDxgi, 'utf8'), 'external-writer-owned');
  assert.equal(await readFile(fx.currentPath, 'utf8'), journal);
  assert.equal(await sha256File(fx.preserved(fx.beforeDxgi)), fx.beforeDxgi);
});

test('changed game identity cannot replay a captured restore transaction', async t => {
  const fx = await transactionFixture(t);
  await applyProviderSlot(fx.options);
  await writeFile(fx.gameExecutable, 'new-game-binary');
  fx.manifest.gameExecutableSha256 = await sha256File(fx.gameExecutable);
  await writeFile(fx.manifestPath, JSON.stringify(fx.manifest));
  await assert.rejects(rollbackProviderSlot(fx.options), /transaction-identity-mismatch/);
  assert.equal(await sha256File(fx.liveDxgi), fx.mutarHash);
  assert.equal(await sha256File(fx.preserved(fx.beforeDxgi)), fx.beforeDxgi);
});

test('journal identity, roles, provider hold and filesystem indirection cannot widen restore authority', async t => {
  for (const mutation of [
    journal => { journal.gameRoot = path.dirname(journal.gameRoot); },
    journal => { journal.transaction.id = '../outside'; },
    journal => { journal.transaction.files[1].role = 'arbitrary-file'; },
    journal => { journal.transaction.provider = 'starfield2vr'; journal.transaction.nativeAuthorityVerified = true; },
    journal => { journal.transaction.previous = { provider: 'starfield2vr', version: 'v1.3.0' }; },
  ]) {
    const fx = await transactionFixture(t);
    await applyProviderSlot(fx.options);
    const journal = JSON.parse(await readFile(fx.currentPath, 'utf8'));
    mutation(journal);
    await writeFile(fx.currentPath, JSON.stringify(journal));
    await assert.rejects(rollbackProviderSlot(fx.options), /(?:provider-slot-|starfield2vr-native-qualification-unavailable)/);
    assert.equal(await sha256File(fx.liveDxgi), fx.mutarHash);
    assert.equal(await sha256File(fx.preserved(fx.beforeDxgi)), fx.beforeDxgi);
  }
  const fx = await transactionFixture(t);
  const outside = path.join(fx.root, 'outside'); await mkdir(outside);
  await symlink(outside, path.join(fx.providers, 'mutar-openxr', 'slot-backups'), process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(applyProviderSlot(fx.options), /reparse-path-blocked/);
  assert.deepEqual(await readdir(outside), []);
  assert.equal(await sha256File(fx.liveDxgi), fx.beforeDxgi);
});

test('a failed second-file commit restores the first file and leaves both preserved copies', async t => {
  const fx = await transactionFixture(t);
  await assert.rejects(applyProviderSlot(fx.options, { checkpoint: async phase => {
    if (phase === 'backed-up:openxr-loader') throw new Error('fixture-second-file-fault');
  } }), /fixture-second-file-fault/);
  await assertOriginalImages(fx);
  assert.equal(JSON.parse(await readFile(fx.currentPath, 'utf8')).transaction.state, 'ROLLED_BACK');
});

test('provider manifest changes during a transaction cause restoration, while update-status-only changes do not', async t => {
  const fx = await transactionFixture(t);
  await assert.rejects(applyProviderSlot(fx.options, { checkpoint: async phase => {
    if (phase !== 'installed:injection-proxy') return;
    fx.manifest.providers['mutar-openxr'].version = 'other-owner';
    await writeFile(fx.manifestPath, JSON.stringify(fx.manifest));
  } }), /manifest-concurrent-change/);
  await assertOriginalImages(fx);
  fx.manifest.providers['mutar-openxr'].version = 'v2.0.1.Public';
  await writeFile(fx.manifestPath, JSON.stringify(fx.manifest));
  await applyProviderSlot(fx.options, { checkpoint: async phase => {
    if (phase !== 'installed:injection-proxy') return;
    fx.manifest.updates = { schemaVersion: 'stephanos.starfield-vr-updates.v1', providers: {} };
    await writeFile(fx.manifestPath, JSON.stringify(fx.manifest));
  } });
  assert.equal(await sha256File(fx.liveDxgi), fx.mutarHash);
});

test('unowned legacy backups remain held even when the selected files already match', async t => {
  const fx = await transactionFixture(t);
  await writeFile(fx.liveDxgi + '.stephanos-backup', 'sole-legacy-copy');
  await assert.rejects(applyProviderSlot({ ...fx.options, provider: 'vorpx' }), /stale-backup/);
  assert.equal(await readFile(fx.liveDxgi + '.stephanos-backup', 'utf8'), 'sole-legacy-copy');
  assert.equal(await sha256File(fx.liveDxgi), fx.beforeDxgi);
});

test('restore requires the explicit existing apply intent and accepts no CLI proof or authority injection', async t => {
  const fx = await transactionFixture(t);
  await applyProviderSlot(fx.options);
  const before = await readFile(fx.currentPath, 'utf8');
  await assert.rejects(rollbackProviderSlot({ ...fx.options, apply: false }), /rollback-apply-required/);
  assert.equal(await readFile(fx.currentPath, 'utf8'), before);
  assert.equal(await sha256File(fx.liveDxgi), fx.mutarHash);
  for (const argument of ['--proof', '--native-authority', '--checkpoint', '--lock-operation']) {
    const child = spawnSync(process.execPath, [providerSlotScript, '--manifest', fx.manifestPath,
      '--provider', 'mutar-openxr', '--rollback', '--apply', argument, 'true'], { encoding: 'utf8' });
    assert.equal(child.status, 2);
    assert.match(child.stderr, /unsupported-argument/);
  }
  const ambiguous = spawnSync(process.execPath, [providerSlotScript, '--manifest', fx.manifestPath,
    '--provider', 'mutar-openxr', '--recover', '--rollback', '--apply'], { encoding: 'utf8' });
  assert.equal(ambiguous.status, 2);
  assert.match(ambiguous.stderr, /operation-ambiguous/);
  assert.equal(await readFile(fx.currentPath, 'utf8'), before);
});

test('real OS-lifetime exclusion rejects competing CLI writers and releases after process death', async t => {
  const fx = await transactionFixture(t);
  const holder = spawn(process.execPath, ['--input-type=module', '-e', String.raw`
    const { withProviderSlotLock } = await import(process.argv[1]);
    try { await withProviderSlotLock(process.argv[2], async () => {
      process.send({ held: true }); await new Promise(() => { setInterval(() => {}, 1000); });
    }); } catch (error) { process.send({ error: String(error.message) }); process.exitCode = 1; process.disconnect(); }
  `, new URL('./starfield-vr-provider-slot.mjs', import.meta.url).href, fx.game],
  { stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
  t.after(() => { if (holder.exitCode === null && holder.signalCode === null) holder.kill('SIGKILL'); });
  const held = await Promise.race([once(holder, 'message').then(([message]) => message),
    new Promise((_, reject) => { const timer = setTimeout(() => reject(new Error('native-slot-mutex-timeout')), 10000); timer.unref(); })]);
  assert.equal(held.held, true, held.error || 'Native slot mutex was not acquired.');
  const alternate = path.join(fx.vr, 'alternate-provider-cache.json');
  const resolvedGame = await realpath(fx.game);
  await writeFile(alternate, JSON.stringify({ ...fx.manifest, gameRoot: resolvedGame,
    gameExecutablePath: path.join(resolvedGame, 'Starfield.exe'), liveSlotPath: path.join(resolvedGame, 'dxgi.dll') }));
  const blocked = spawnSync(process.execPath, [providerSlotScript, '--manifest', alternate, '--provider', 'mutar-openxr', '--apply'], { encoding: 'utf8' });
  assert.equal(blocked.status, 2, blocked.stdout + blocked.stderr);
  assert.match(blocked.stderr, /provider-slot-busy/);
  assert.equal(await sha256File(fx.liveDxgi), fx.beforeDxgi);
  await terminate(holder);
  const result = spawnSync(process.execPath, [providerSlotScript, '--manifest', fx.manifestPath, '--provider', 'mutar-openxr', '--apply'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).verdict, STARFIELD_VR_PROVIDER_SLOT_READY);
  assert.equal(await sha256File(fx.liveDxgi), fx.mutarHash);
  const rolledBack = spawnSync(process.execPath, [providerSlotScript, '--manifest', fx.manifestPath, '--provider', 'mutar-openxr', '--rollback', '--apply'], { encoding: 'utf8' });
  assert.equal(rolledBack.status, 0, rolledBack.stderr);
  await assertOriginalImages(fx);
});

// #1904 launch guard: one genuinely valid full test fixture and seven distinct invalid variants
// All tests must supply matching candidate/game identity to outer checker; the valid case has zero blockers,
// the seven denial cases each have exactly one launch-guard blocker plus their own mismatch blockers.
const validFullQualification = {
  schemaVersion: 'stephanos.starfield-vr-provider-qualification.v1',
  verdict: 'STARFIELD_VR_PROVIDER_QUALIFIED',
  provider: 'starfield2vr',
  repository: 'Kingmemarley/Starfield2VR',
  version: 'v1.3.0',
  candidateDigest: 'a'.repeat(64),
  gameExecutableSha256: 'b'.repeat(64),
  gameVersion: '1.16.244',
  distribution: 'steam',
  openxrRuntime: 'meta',
  transport: 'meta-air-link',
  evidencePacketSha256: 'd'.repeat(64),
  verifiedAtUtc: new Date().toISOString(),
  checks: { compatibility: true, dependencies: true, localPatches: true, startup: true, saveLoad: true, rollback: true },
  files: [
    { role: 'injection-proxy', sha256: 'e'.repeat(64) },
    { role: 'openxr-loader', sha256: 'f'.repeat(64) },
  ],
  diagnosticOnly: false,
  deploymentAllowed: true,
};

const validFiles = [
  { role: 'injection-proxy', sha256: 'e'.repeat(64) },
  { role: 'openxr-loader', sha256: 'f'.repeat(64) },
];

// Test 1: genuinely valid full fixture with matching candidate/game identity - zero blockers expected
test('#1904 launch guard: genuinely valid full fixture passes all checks including launch guard', () => {
  const blockers = starfield2VrQualificationBlockers({
    version: 'v1.3.0',
    candidateDigest: 'a'.repeat(64),
    files: validFiles,
    gameExecutableSha256: 'b'.repeat(64),
    gameVersion: '1.16.244',
    distribution: 'steam',
    qualification: validFullQualification,
  });
  assert.equal(blockers.length, 0, `Expected zero blockers for valid fixture, got: ${blockers.join(', ')}`);
});

// Test 2: launch guard denied - diagnosticOnly=true (seven pre-existing identity checks still pass)
test('#1904 launch guard: denies diagnosticOnly=true with full valid identity', () => {
  const proof = { ...validFullQualification, diagnosticOnly: true };
  const blockers = starfield2VrQualificationBlockers({
    version: 'v1.3.0',
    candidateDigest: 'a'.repeat(64),
    files: validFiles,
    gameExecutableSha256: 'b'.repeat(64),
    gameVersion: '1.16.244',
    distribution: 'steam',
    qualification: proof,
  });
  const guardBlockers = blockers.filter(b => b === 'starfield2vr-launch-guard-not-authorized');
  assert.equal(guardBlockers.length, 1, 'Expected exactly one launch-guard blocker for diagnosticOnly=true');
});

// Test 3: launch guard denied - deploymentAllowed=false (seven pre-existing identity checks still pass)
test('#1904 launch guard: denies deploymentAllowed=false with full valid identity', () => {
  const proof = { ...validFullQualification, deploymentAllowed: false };
  const blockers = starfield2VrQualificationBlockers({
    version: 'v1.3.0',
    candidateDigest: 'a'.repeat(64),
    files: validFiles,
    gameExecutableSha256: 'b'.repeat(64),
    gameVersion: '1.16.244',
    distribution: 'steam',
    qualification: proof,
  });
  const guardBlockers = blockers.filter(b => b === 'starfield2vr-launch-guard-not-authorized');
  assert.equal(guardBlockers.length, 1, 'Expected exactly one launch-guard blocker for deploymentAllowed=false');
});

// Test 4: launch guard denied - absent diagnosticOnly field (seven pre-existing identity checks still pass)
test('#1904 launch guard: denies absent diagnosticOnly with full valid identity', () => {
  const proof = { ...validFullQualification };
  delete proof.diagnosticOnly;
  const blockers = starfield2VrQualificationBlockers({
    version: 'v1.3.0',
    candidateDigest: 'a'.repeat(64),
    files: validFiles,
    gameExecutableSha256: 'b'.repeat(64),
    gameVersion: '1.16.244',
    distribution: 'steam',
    qualification: proof,
  });
  const guardBlockers = blockers.filter(b => b === 'starfield2vr-launch-guard-not-authorized');
  assert.equal(guardBlockers.length, 1, 'Expected exactly one launch-guard blocker for absent diagnosticOnly');
});

// Test 5: launch guard denied - absent deploymentAllowed field (seven pre-existing identity checks still pass)
test('#1904 launch guard: denies absent deploymentAllowed with full valid identity', () => {
  const proof = { ...validFullQualification };
  delete proof.deploymentAllowed;
  const blockers = starfield2VrQualificationBlockers({
    version: 'v1.3.0',
    candidateDigest: 'a'.repeat(64),
    files: validFiles,
    gameExecutableSha256: 'b'.repeat(64),
    gameVersion: '1.16.244',
    distribution: 'steam',
    qualification: proof,
  });
  const guardBlockers = blockers.filter(b => b === 'starfield2vr-launch-guard-not-authorized');
  assert.equal(guardBlockers.length, 1, 'Expected exactly one launch-guard blocker for absent deploymentAllowed');
});

// Test 6: launch guard denied - string "false" instead of boolean false (seven pre-existing identity checks still pass)
test('#1904 launch guard: denies string diagnosticOnly="false" with full valid identity', () => {
  const proof = { ...validFullQualification, diagnosticOnly: 'false' };
  const blockers = starfield2VrQualificationBlockers({
    version: 'v1.3.0',
    candidateDigest: 'a'.repeat(64),
    files: validFiles,
    gameExecutableSha256: 'b'.repeat(64),
    gameVersion: '1.16.244',
    distribution: 'steam',
    qualification: proof,
  });
  const guardBlockers = blockers.filter(b => b === 'starfield2vr-launch-guard-not-authorized');
  assert.equal(guardBlockers.length, 1, 'Expected exactly one launch-guard blocker for string diagnosticOnly');
});

// Test 7: launch guard denied - string "true" instead of boolean true (seven pre-existing identity checks still pass)
test('#1904 launch guard: denies string deploymentAllowed="true" with full valid identity', () => {
  const proof = { ...validFullQualification, deploymentAllowed: 'true' };
  const blockers = starfield2VrQualificationBlockers({
    version: 'v1.3.0',
    candidateDigest: 'a'.repeat(64),
    files: validFiles,
    gameExecutableSha256: 'b'.repeat(64),
    gameVersion: '1.16.244',
    distribution: 'steam',
    qualification: proof,
  });
  const guardBlockers = blockers.filter(b => b === 'starfield2vr-launch-guard-not-authorized');
  assert.equal(guardBlockers.length, 1, 'Expected exactly one launch-guard blocker for string deploymentAllowed');
});

// Test 8: pre-existing mismatch checks still work - candidateDigest mismatch blocks independently
test('#1904 pre-existing checks: candidateDigest mismatch blocks even with valid launch guard', () => {
  const blockers = starfield2VrQualificationBlockers({
    version: 'v1.3.0',
    candidateDigest: 'wrong'.repeat(16), // Different from proof.candidateDigest
    files: validFiles,
    gameExecutableSha256: 'b'.repeat(64),
    gameVersion: '1.16.244',
    distribution: 'steam',
    qualification: validFullQualification,
  });
  assert.ok(blockers.includes('starfield2vr-qualification-candidate-mismatch'), 'Should block on candidate mismatch');
  assert.ok(!blockers.includes('starfield2vr-launch-guard-not-authorized'), 'Launch guard should pass');
});

test('foreign Xbox image cannot become the rollback baseline of a new provider selection', async t => {
  const fx = await transactionFixture(t);
  await applyProviderSlot(fx.options);
  const canonical = await readFile(fx.currentPath, 'utf8');
  await writeFile(fx.liveDxgi, 'external Xbox installer bytes');
  const xboxHash = await sha256File(fx.liveDxgi);
  await assert.rejects(() => applyProviderSlot({ ...fx.options, provider: 'vorpx' }),
    /provider-slot-managed-baseline-mismatch:injection-proxy/);
  assert.equal(await sha256File(fx.liveDxgi), xboxHash);
  assert.equal(await sha256File(fx.liveLoader), fx.loaderHash);
  assert.equal(await readFile(fx.currentPath, 'utf8'), canonical);
  const xboxBackup = path.join(fx.providers, 'vorpx', 'slot-backups', xboxHash + '.dll');
  await assert.rejects(() => lstat(xboxBackup), { code: 'ENOENT' });
  await writeFile(fx.liveDxgi, 'mutar-driver');
  assert.equal((await applyProviderSlot({ ...fx.options, provider: 'vorpx' })).verdict, STARFIELD_VR_PROVIDER_SLOT_READY);
});

test('no-op cannot relabel a foreign image even when it matches the newly selected provider', async t => {
  const fx = await transactionFixture(t);
  await applyProviderSlot(fx.options);
  const saved = await readFile(fx.currentPath, 'utf8');
  await copyFile(fx.vorpxDxgi, fx.liveDxgi);
  await assert.rejects(() => applyProviderSlot({ ...fx.options, provider: 'vorpx' }),
    /provider-slot-managed-baseline-mismatch:injection-proxy/);
  await applyProviderSlot({ ...fx.options, provider: 'vorpx', apply: false });
  assert.equal(await readFile(fx.currentPath, 'utf8'), saved);
  assert.equal(await sha256File(fx.liveDxgi), fx.vorpxHash);
});

test('legacy partial no-op receipt cannot adopt an unrecorded live loader', async t => {
  const fx = await transactionFixture(t);
  const options = { ...fx.options, provider: 'vorpx' };
  const ready = await applyProviderSlot(options);
  assert.equal(ready.changed, false);
  const receipt = JSON.parse(await readFile(fx.currentPath, 'utf8'));
  assert.equal(receipt.transaction, undefined);
  assert.equal(receipt.files.length, 2);
  receipt.files = receipt.files.filter(file => file.role === 'injection-proxy');
  await writeFile(fx.currentPath, JSON.stringify(receipt));
  await assert.rejects(() => applyProviderSlot(options), /provider-slot-managed-baseline-unproven:openxr-loader/);
  await lstat(fx.liveLoader);
  assert.equal(await sha256File(fx.liveLoader), fx.beforeLoader);
});

test('rolled-back managed estate must still match the exact saved prior image before a fresh selection', async t => {
  const fx = await transactionFixture(t);
  await applyProviderSlot(fx.options);
  await rollbackProviderSlot(fx.options);
  const saved = await readFile(fx.currentPath, 'utf8');
  await writeFile(fx.liveLoader, 'divergent loader after rollback');
  await assert.rejects(() => applyProviderSlot(fx.options), /provider-slot-managed-baseline-mismatch:openxr-loader/);
  assert.equal(await readFile(fx.currentPath, 'utf8'), saved);
  await writeFile(fx.liveLoader, 'old-loader');
  assert.equal((await applyProviderSlot(fx.options)).verdict, STARFIELD_VR_PROVIDER_SLOT_READY);
});

test('attended native readback uses the real slot lock, exact current receipt and both actual managed files', async t => {
  const fx = await fixture();
  t.after(() => rm(fx.root, {recursive:true,force:true}));
  const {readAttendedMutarSlot,withProviderSlotLock} = await import('./starfield-vr-provider-slot.mjs');
  const pathToReceipt = path.join(fx.vr,'starfield-vr-provider-slot-current.json');
  const result = await applySlot({manifestPath:fx.manifestPath,provider:'mutar-openxr',apply:true});
  assert.equal(result.applied,true);
  const args = {manifestPath:fx.manifestPath,expectedReceiptSha256:await sha256File(pathToReceipt)};
  await withProviderSlotLock(fx.game, async () => assert.rejects(readAttendedMutarSlot(args), /provider-slot-busy/));
  const observed = await readAttendedMutarSlot(args);
  assert.equal(observed.gameSha256,fx.gameExecutableHash);
  assert.deepEqual(observed.files,[{role:'injection-proxy',sha256:fx.mutarHash},{role:'openxr-loader',sha256:fx.loaderHash}]);
  await assert.rejects(readAttendedMutarSlot({...args,expectedReceiptSha256:'f'.repeat(64)}), /receipt-mismatch/);
  await assert.rejects(readAttendedMutarSlot({...args,expectedTransactionId:observed.transactionId}), /terminal-restoration-unproven/);
  await writeFile(fx.liveLoader,'foreign lib');
  await assert.rejects(readAttendedMutarSlot(args), /managed-baseline-mismatch:openxr-loader/);
  assert.equal(await readFile(fx.liveLoader,'utf8'),'foreign lib');
  assert.equal(await sha256File(pathToReceipt),args.expectedReceiptSha256);
});


test('attended host binding: signed locked apply and cleanup-only restore through incumbent writer', async t => {
  const fx = await fixture();
  t.after(() => rm(fx.root,{recursive:true,force:true}));
  const candidate = await addQualifiedStarfield2Vr(fx);
  const route = {manifestPath: fx.manifestPath, provider: 'mutar-openxr', apply: true};
  await applyProviderSlot(route);
  const priorPath = path.join(fx.vr,'starfield-vr-provider-slot-current.json');
  const prior = await readFile(priorPath);
  const keys=generateKeyPairSync('ed25519');
  const spki=keys.publicKey.export({type:'spki',format:'der'});
  const hash = content => createHash('sha256').update(content).digest('hex');
  // The production export cannot accept fixture trust. Replace only its
  // private registry lookup in a separate temporary module; use its actual
  // entry point, OS slot lock, filesystem writer, verification and cleanup.
  const source = await readFile(providerSlotScript,'utf8');
  const lookup = 'const check = await readProtectedAttendedIssuer();';
  assert.equal(source.split(lookup).length,2);
  const temporary = path.join(path.dirname(providerSlotScript),'attended-writer-fixture-'+randomUUID()+'.mjs');
  t.after(() => rm(temporary,{force:true}));
  const crashSeam = 'await rollbackProviderSlot({...options, expectedTransactionId: payload.transactionId});';
  assert.equal(source.split(crashSeam).length,2);
  await writeFile(temporary,source.replace(crashSeam,
    'await rollbackProviderSlot({...options, expectedTransactionId: payload.transactionId},'+
    ' {checkpoint: async phase => { if (process.env.STEPHANOS_TEST_INTERRUPT_ATTENDED_RESTORE === phase) process.exit(74); }});').replace(lookup,
    'const check = createAttendedSlotAdmissionVerifier({authoritySpki: Buffer.from('+
    JSON.stringify(spki.toString('base64'))+', "base64"), authoritySpkiSha256: '+JSON.stringify(hash(spki))+'});'),{flag:'wx'});
  const {runProtectedAttendedSlot:run} = await import(pathToFileURL(temporary));
  const now = Date.now();
  const before = [await sha256File(fx.liveDxgi), await sha256File(fx.liveLoader)];
  const after = candidate.files.map(file => file.sha256);
  const payload = {scope:'starfield2vr-attended-playtest-v1',action:'apply',
    attemptId:randomUUID(),transactionId:randomUUID(),launchToken:randomUUID(),
    admissionSha256:'a'.repeat(64), gameSha256:fx.gameExecutableHash, previousReceiptSha256:hash(prior),
    packageSha256:candidate.candidateDigest, hostId:'local-fixture-host', userSessionId:1,
    issuedAt:now-100,expiresAt:now+60000,before,after};
  const fields=['scope','action','attemptId','transactionId','launchToken','admissionSha256','gameSha256',
    'previousReceiptSha256','packageSha256','hostId','userSessionId','issuedAt','expiresAt','before','after'];
  const exitKeys=['pid','bornFiletime100ns','exitFiletime100ns','xrReleasedFiletime100ns','exitCode','xrCustodyReleased','launchAllowed','committedReceiptSha256'];
  const signed = (row,key=keys.privateKey) => ({payload:row, signature:sign(null,Buffer.from(JSON.stringify(
    ['step-1904-attended-provider-slot-v1',...fields.concat(row.action==='restore'?exitKeys:[]).map(k=>row[k])])),key).toString('base64url')});
  const binding={...payload,provider:'starfield2vr',admissionState:'CONSUMED_EXACTLY_ONCE',launchExpiresAt:now+60000,
    sourceTree:'b'.repeat(40),profileSha256:'c'.repeat(64),observerReceiptSha256:'d'.repeat(64),observerDllSha256:'e'.repeat(64) };
  const manifestPath=fx.manifestPath;
  await assert.rejects(()=>run({manifestPath,receipt:signed(payload,generateKeyPairSync('ed25519').privateKey),binding}),/INVALID_AUTHORITY_SIGNATURE/);
  assert.deepEqual(await readFile(priorPath),prior);
  const applied = await run({manifestPath,receipt:signed(payload),binding});
  assert.equal(applied.transactionId,payload.transactionId);
  assert.equal(applied.state,'COMMITTED');
  assert.equal(applied.launchAllowed,false);
  assert.deepEqual([await sha256File(fx.liveDxgi),await sha256File(fx.liveLoader)],after);
  await assert.rejects(()=>run({manifestPath,receipt:signed(payload),binding}),/attended-slot-current-transaction-held/);
  await assert.rejects(()=>applyProviderSlot(route),/provider-slot-attended-admission-mismatch/);
  const nativeProcess={pid:131,bornFiletime100ns:'134000000000000001',exitFiletime100ns:'134000000000000010',exitCode:0};
  const restoration={...payload,action:'restore',...nativeProcess,xrReleasedFiletime100ns:'134000000000000008',xrCustodyReleased:true,launchAllowed:false,committedReceiptSha256:applied.receiptSha256};
  const expiredBinding={...binding,launchExpiresAt:now-1};
  await assert.rejects(()=>run({manifestPath,receipt:signed(restoration),binding:expiredBinding,nativeProcess:{...nativeProcess,pid:132}}),/LIVE_EXIT_OR_XR_RELEASE_NOT_VERIFIED/);
  const interruptArgs={manifestPath,receipt:signed(restoration),binding:expiredBinding,nativeProcess};
  const child=spawn(process.execPath,['--input-type=module','-e',
    'const {runProtectedAttendedSlot}=await import(process.argv[1]); await runProtectedAttendedSlot(JSON.parse(process.argv[2]));',
    pathToFileURL(temporary).href,JSON.stringify(interruptArgs)],{
      env:{...process.env,STEPHANOS_TEST_INTERRUPT_ATTENDED_RESTORE:'restore-vacated:injection-proxy'},stdio:'ignore'});
  const [childCode]=await once(child,'exit');
  assert.equal(childCode,74);
  const interruptedRaw=await readFile(priorPath,'utf8');
  const interrupted=JSON.parse(interruptedRaw);
  assert.equal(interrupted.transaction.state,'RESTORING');
  assert.equal(hash(interrupted.transaction.attendedRestore.committedRaw),applied.receiptSha256);
  await assert.rejects(()=>lstat(fx.liveDxgi), {code:'ENOENT'});
  assert.equal(await sha256File(fx.liveLoader),after[1]);
  const foreign={...interrupted,transaction:{...interrupted.transaction,providerVersion:'foreign'}};
  await writeFile(priorPath,JSON.stringify(foreign));
  const fresh={...restoration,issuedAt:Date.now()-1,expiresAt:Date.now()+59000};
  await assert.rejects(()=>run({manifestPath,receipt:signed(fresh),binding:expiredBinding,nativeProcess}),/attended-slot-resume-foreign-journal/);
  await assert.rejects(()=>lstat(fx.liveDxgi), {code:'ENOENT'});
  await writeFile(priorPath,interruptedRaw);
  const restored=await run({manifestPath,receipt:signed(fresh),binding:expiredBinding,nativeProcess});
  assert.equal(restored.transactionId,payload.transactionId);
  assert.equal(restored.state,'ROLLED_BACK');
  assert.equal(restored.restoredProvider,'mutar-openxr');
  assert.equal(restored.launchAllowed,false);
  assert.deepEqual([await sha256File(fx.liveDxgi),await sha256File(fx.liveLoader)],before);
  await assert.rejects(()=>run({manifestPath,receipt:signed(restoration),binding:expiredBinding,nativeProcess}),/exact-committed-transaction-required/);
});
