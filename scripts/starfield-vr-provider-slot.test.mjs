import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  STARFIELD_VR_PROVIDER_SLOT_DRY_RUN,
  STARFIELD_VR_PROVIDER_SLOT_READY,
  applyProviderSlot,
  buildProviderSlotPlan,
  sha256File,
} from './starfield-vr-provider-slot.mjs';

const providerSlotScript = fileURLToPath(new URL('./starfield-vr-provider-slot.mjs', import.meta.url));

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
