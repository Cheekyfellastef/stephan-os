import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import test from 'node:test';

const run = promisify(execFile);
const powershell = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
const options = {
  windowsHide: true,
  timeout: 30_000,
  maxBuffer: 64 * 1024,
  env: { ...process.env, PSModulePath: join(powershell, '..', 'Modules') },
};
const bankRunner = 'run-battle-bridge-recovery-lifeboat-bank-v1.ps1';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const readJson = async path => JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, ''));

async function waitForFile(path) {
  const until = Date.now() + 12_000;
  while (Date.now() < until) {
    try { return await readFile(path); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    await delay(40);
  }
  assert.fail('Fixture probe did not enter');
}

test('bank start identifies the verified runner while its first probe is pending', {
  skip: process.platform !== 'win32',
}, async t => {
  const root = await mkdtemp(join(tmpdir(), 'lifeboat-bank-proof-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const bank = join(root, 'banks', 'A');
  const status = join(root, 'status');
  const actions = join(bank, 'actions');
  const github = join(bank, 'github');
  await Promise.all([actions, github, status].map(path => mkdir(path, { recursive: true })));
  const runner = join(bank, bankRunner);
  const action = join(actions, 'battle-bridge-lifeboat-fixed-control-plane-actions-v1.ps1');
  const claim = join(github, 'invoke-battle-bridge-recovery-lifeboat-github-claim-v1.ps1');
  await copyFile(new URL('./windows/' + bankRunner, import.meta.url), runner);
  const actionStub = [
    'param([string]$Action)',
    '$bank = Split-Path -Parent $PSScriptRoot',
    "if ($Action -eq 'PROBE_BATTLE_BRIDGE') {",
    "  [IO.File]::WriteAllText((Join-Path $bank 'entered'), 'yes')",
    '  $deadline = [DateTime]::UtcNow.AddSeconds(16)',
    "  while (-not [IO.File]::Exists((Join-Path $bank 'release'))) {",
    "    if ([DateTime]::UtcNow -gt $deadline) { throw 'Fixture deadline' }",
    '    Start-Sleep -Milliseconds 50',
    '  }',
    '}',
    "[pscustomobject]@{ok=$true;action=$Action;finalVerdict='FIXTURE';blocker='';startRequested=$false} | ConvertTo-Json -Compress",
  ].join('\n');
  await writeFile(action, actionStub);
  await writeFile(claim, `'{"verdict":"FIXTURE","blocker":""}'`);
  await writeFile(join(bank, 'version.txt'), '1.3.0');
  const manifest = sha(`runner=${sha(await readFile(runner))}\naction=${sha(await readFile(action))}\nclaim=${sha(await readFile(claim))}\nversion=1.3.0\n`);
  await writeFile(join(bank, 'manifest.sha256'), manifest);
  const heartbeat = join(status, 'bank-A-heartbeat.json');
  const startPath = join(status, 'bank-A-start.json');
  const prior = { healthy: true, previousFixture: true };
  await writeFile(heartbeat, JSON.stringify(prior));
  const args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', runner];
  const running = run(powershell, args, options);
  running.catch(() => {}); // The fixture always joins the child, including on assertion failure.
  let start;
  try {
    await waitForFile(join(bank, 'entered'));
    start = await readJson(startPath);
    assert.deepEqual(await readJson(heartbeat), prior);
    assert.equal(start.bankId, 'A');
    assert.equal(start.manifestSha256, manifest);
    assert.equal(start.taskLaunchProven, false);
    assert.equal(start.runnerProcess.pid, running.child.pid);
    const creation = await run(powershell, ['-NoProfile', '-NonInteractive', '-Command',
      `(Get-Process -Id ${running.child.pid}).StartTime.ToUniversalTime().ToString('o')`], options);
    assert.equal(start.runnerProcess.createdAtUtc, creation.stdout.trim());
  } finally {
    await writeFile(join(bank, 'release'), 'yes');
    await running;
  }
  const complete = await readJson(heartbeat);
  assert.deepEqual(complete.runnerProcess, start.runnerProcess);
  assert.equal(complete.startedAtUtc, start.startedAtUtc);
  assert.equal(complete.startObservationPublished, true);
  assert.equal(complete.healthy, true);

  await run(powershell, [...args, '-SelfTestOnly'], options);
  assert.deepEqual(await readJson(startPath), start);
  assert.equal((await readJson(heartbeat)).startObservationPublished, false);

  const replacement = run(powershell, args, options);
  await replacement;
  const later = await readJson(startPath);
  assert.equal(later.runnerProcess.pid, replacement.child.pid);
  assert.notEqual(later.startedAtUtc, start.startedAtUtc);
  assert.deepEqual((await readJson(heartbeat)).runnerProcess, later.runnerProcess);

  // Reject a changed payload before publishing either observation.
  const beforeInvalid = await readFile(heartbeat);
  await writeFile(join(bank, 'manifest.sha256'), '0'.repeat(64));
  await assert.rejects(run(powershell, args, options));
  assert.deepEqual(await readFile(heartbeat), beforeInvalid);
  assert.deepEqual(await readJson(startPath), later);

  // An unavailable advisory destination cannot interrupt the runner or overwrite prior health.
  await writeFile(join(bank, 'manifest.sha256'), manifest);
  await rm(startPath);
  await mkdir(startPath);
  await run(powershell, args, options);
  const degraded = await readJson(heartbeat);
  assert.equal(degraded.healthy, true);
  assert.equal(degraded.startObservationPublished, false);
});
