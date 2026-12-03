import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, mkdir, copyFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

test('direct CLI runs from a path with spaces, percent, and hash characters and fails real validation errors', async () => {
  const root = await mkdtemp(join(tmpdir(), 'stephanos-validator-'));
  try {
    const directory = join(root, 'path with spaces % and #');
    await mkdir(directory);
    const script = join(directory, 'validate-landing-page.mjs');
    await copyFile(new URL('./validate-landing-page.mjs', import.meta.url), script);

    // The fixture deliberately lacks launcher files. The child performs no
    // network request: only server-health I/O is stubbed, not validation logic.
    const preload = "globalThis.fetch = async () => ({ ok: true, json: async () => ({ ok: true }) });";
    const child = spawnSync(process.execPath, [
      '--import', `data:text/javascript,${encodeURIComponent(preload)}`,
      script,
    ], { cwd: root, encoding: 'utf8', timeout: 10_000 });

    assert.ifError(child.error);
    assert.equal(child.signal, null);
    assert.equal(child.status, 1, child.stdout + child.stderr);
    assert.match(child.stderr, /Starting landing page regression check/);
    assert.match(child.stdout, /\[file_not_found\]/);
    assert.match(child.stderr, /VALIDATION FAILED/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('importing the validator as a module does not execute the CLI', () => {
  const source = new URL('./validate-landing-page.mjs', import.meta.url).href;
  const child = spawnSync(process.execPath, [
    '--input-type=module',
    '-e',
    `const module = await import(${JSON.stringify(source)}); console.log(typeof module.LandingPageValidator);`,
  ], { encoding: 'utf8', timeout: 10_000 });

  assert.ifError(child.error);
  assert.equal(child.status, 0, child.stdout + child.stderr);
  assert.equal(child.stdout.trim(), 'function');
  assert.doesNotMatch(child.stderr, /Starting landing page regression check/);
});
