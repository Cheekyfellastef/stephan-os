import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { generateSpatialBridgeIcon } from '../apps/spatial-bridge/tools/build-icons.mjs';

test('local build preserves strict source proof and serves deterministic PWA icons from generated dist', async (t) => {
  const fixtureRoot = mkdtempSync(join(tmpdir(), 'stephanos-generated-icon-serving-'));
  t.after(() => rmSync(fixtureRoot, { recursive: true, force: true }));
  const copy = (relative) => {
    const target = join(fixtureRoot, relative);
    mkdirSync(dirname(target), { recursive: true });
    cpSync(new URL(`../${relative}`, import.meta.url), target, { recursive: true });
  };
  for (const relative of ['scripts/build-stephanos-ui.mjs', 'scripts/stephanos-build-utils.mjs',
    'scripts/serve-stephanos-dist.mjs', 'shared', 'apps/spatial-bridge/tools/build-icons.mjs',
    'apps/spatial-bridge/icons/icon-source.json']) copy(relative);
  for (const relative of ['stephanos-ui/src', 'apps/music-tile', 'fixture-bin']) {
    mkdirSync(join(fixtureRoot, relative), { recursive: true });
  }
  for (const [relative, content] of Object.entries({
    'package.json': '{"type":"module"}',
    'stephanos-ui/package.json': '{"version":"fixture"}',
    'stephanos-ui/package-lock.json': '{}',
    'stephanos-ui/vite.config.js': '',
    'stephanos-ui/index.html': '<html></html>',
  })) writeFileSync(join(fixtureRoot, relative), content);

  // Exercise the actual build orchestration with Vite's empty-output behavior.
  // No dependency install or live checkout build is needed by this regression.
  const viteFixture = join(fixtureRoot, 'fixture-bin', 'vite.mjs');
  writeFileSync(viteFixture, `const {mkdirSync,rmSync,writeFileSync} = await import('node:fs');
    const {resolve} = await import('node:path');
    const output=resolve(process.cwd(),'../apps/stephanos/dist');
    rmSync(output,{recursive:true,force:true});mkdirSync(output,{recursive:true});
    writeFileSync(resolve(output,'index.html'),'<!doctype html><html>Fixture</html>');`);
  const npmFixture = join(fixtureRoot, 'fixture-bin', process.platform === 'win32' ? 'npm.cmd' : 'npm');
  writeFileSync(npmFixture, process.platform === 'win32'
    ? `@echo off\r\n"${process.execPath}" "${viteFixture}"\r\n`
    : '#!/bin/sh\nexec "$STEPHANOS_FIXTURE_NODE" "$STEPHANOS_FIXTURE_VITE"\n', { mode: 0o755 });
  const build = spawnSync(process.execPath, ['scripts/build-stephanos-ui.mjs'], {
    cwd: fixtureRoot, encoding: 'utf8', windowsHide: true, timeout: 30_000,
    env: { ...process.env, PATH: `${join(fixtureRoot, 'fixture-bin')}${delimiter}${process.env.PATH || ''}`,
      STEPHANOS_FIXTURE_NODE: process.execPath, STEPHANOS_FIXTURE_VITE: viteFixture },
  });
  assert.equal(build.status, 0, build.stderr || build.error?.message || build.stdout);
  const spec = JSON.parse(readFileSync(join(fixtureRoot, 'apps/spatial-bridge/icons/icon-source.json')));
  const { createStephanosDistServer } = await import(pathToFileURL(join(fixtureRoot, 'scripts/serve-stephanos-dist.mjs')));
  let currentBuild = true;
  const server = createStephanosDistServer({ readRuntimeSnapshot: () => {
    const head = 'a'.repeat(40), fingerprint = 'b'.repeat(64);
    const metadata = { gitCommit: head, sourceFingerprint: fingerprint,
      runtimeMarker: `antifriction-live-v3::${head}::${fingerprint.slice(0, 12)}` };
    return { expectedHead: head, observedHead: currentBuild ? head : 'c'.repeat(40),
      metadata, embeddedMetadata: { ...metadata } };
  } });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;

  for (const size of [192, 512]) {
    const path = `apps/spatial-bridge/icons/icon-${size}.png`;
    assert.equal(existsSync(join(fixtureRoot, path)), false, 'build must leave source icon path absent');
    const response = await fetch(`${origin}/${path}?manifest-probe=1`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'image/png');
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.deepEqual(bytes, generateSpatialBridgeIcon(size, spec));
    assert.equal(Number(response.headers.get('content-length')), bytes.length);
    assert.equal(bytes.readUInt32BE(16), size);
    assert.equal(bytes.readUInt32BE(20), size);
  }
  assert.equal((await fetch(`${origin}/apps/spatial-bridge/icons/icon-999.png`)).status, 404);
  // A stale source file cannot substitute for missing generated build output.
  rmSync(join(fixtureRoot, 'apps/stephanos/dist/spatial-bridge/icons/icon-192.png'));
  writeFileSync(join(fixtureRoot, 'apps/spatial-bridge/icons/icon-192.png'), 'stale source output');
  assert.equal((await fetch(`${origin}/apps/spatial-bridge/icons/icon-192.png`)).status, 404);
  currentBuild = false;
  assert.equal((await fetch(`${origin}/apps/spatial-bridge/icons/icon-512.png`)).status, 503,
    'generated icons must retain the ordinary dist exact-head serving gate');
});
