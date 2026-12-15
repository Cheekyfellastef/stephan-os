import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const git = String.raw`C:\Program Files\Git\cmd\git.exe`;
const node = String.raw`C:\Program Files\nodejs\node.exe`;
const powershell = String.raw`C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe`;
const alternateShell = [
  String.raw`C:\Program Files\PowerShell\7\pwsh.exe`,
  String.raw`C:\Windows\SysWOW64\WindowsPowerShell\v1.0\powershell.exe`,
].find(candidate => fs.existsSync(candidate));
const sourceRoot = fileURLToPath(new URL('../', import.meta.url));
const verifier = 'scripts/windows/install-battle-bridge-recovery-lifeboat-integration-v1.ps1';
const backend = 'stephanos-server/services/permanentBackendRecoveryV1.mjs';
const backendTest = 'stephanos-server/services/permanentBackendRecoveryV1.test.mjs';
const gatewayTest = 'scripts/windows/test-install-stephanos-gateway-task.ps1';
const windows = process.platform === 'win32';

function run(executable, args, cwd, env = process.env) {
  return spawnSync(executable, args, { cwd, env, encoding: 'utf8', timeout: 60_000, windowsHide: true });
}

function createFixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'stephanos recovery executable proof '));
  t.after(() => {
    assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
    assert.match(path.basename(root), /^stephanos recovery executable proof /);
    fs.rmSync(root, { recursive: true, force: true });
  });
  const write = (name, text) => {
    const destination = path.join(root, name);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, text);
  };
  write(verifier, fs.readFileSync(path.join(sourceRoot, verifier), 'utf8'));
  write(backend, ['detectStaleBackend', 'preserveRuntimeState', 'replaceBackend', 'verifyBackendHealth', 'rollbackFromBackup']
    .map(name => `export async function ${name}() {}`).join('\n'));
  write(backendTest, `import assert from 'node:assert/strict';\nassert.equal(process.execPath.toLowerCase(), ${JSON.stringify(node.toLowerCase())});\n`);
  write('scripts/windows/install-stephanos-gateway-task.ps1', 'function Read-GatewayObservation {}\n');
  write(gatewayTest, `$ErrorActionPreference = 'Stop'\nif ((Get-Process -Id $PID).Path -ine '${powershell}') { throw 'Noncanonical gateway test host.' }\n`);
  for (const name of ['install-battle-bridge-recovery-lifeboat-v1.ps1', 'run-battle-bridge-recovery-lifeboat-active-v1.ps1', 'battle-bridge-lifeboat-fixed-control-plane-actions-v1.ps1']) {
    write(`scripts/windows/${name}`, '# Disposable source fixture only.\n');
  }
  const gitRun = (...args) => {
    const result = run(git, args, root);
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
    return result.stdout.trim();
  };
  gitRun('init', '--quiet');
  gitRun('config', 'user.name', 'Recovery verifier fixture');
  gitRun('config', 'user.email', 'recovery-fixture@example.invalid');
  gitRun('config', 'commit.gpgsign', 'false');
  gitRun('add', '--all');
  gitRun('commit', '--quiet', '-m', 'Disposable recovery verification fixture');
  const head = gitRun('rev-parse', 'HEAD');
  const store = path.join(root, '.git', 'local-app-data');
  fs.mkdirSync(path.join(store, 'Stephanos', 'BattleBridgeRecoveryLifeboat'), { recursive: true });
  return { root, head, store, gitRun, write };
}

test('Windows recovery verifier ignores hostile PATH and proves canonical suite hosts', { skip: !windows }, t => {
  const fixture = createFixture(t);
  const shadows = path.join(fixture.root, '.git', 'path-shadows');
  fs.mkdirSync(shadows);
  for (const name of ['git', 'node', 'powershell']) {
    fs.writeFileSync(path.join(shadows, `${name}.cmd`), '@echo off\r\n@echo unexpected>"%STEPHANOS_EXECUTABLE_SHIM_MARKER%"\r\n@exit /b 91\r\n');
  }
  const marker = path.join(fixture.root, '.git', 'unexpected-path-execution');
  const env = { ...process.env, PATH: `${shadows};${process.env.PATH}`, LOCALAPPDATA: fixture.store, STEPHANOS_EXECUTABLE_SHIM_MARKER: marker };
  const result = run(powershell, ['-NoProfile', '-NonInteractive', '-File', path.join(fixture.root, verifier), '-ExpectedHead', fixture.head], fixture.root, env);
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  assert.equal(fs.existsSync(marker), false);
  const receiptPath = path.join(fixture.store, 'Stephanos', 'BattleBridgeRecoveryLifeboat', `source-verification-${fixture.head}.json`);
  const receipt = JSON.parse(fs.readFileSync(receiptPath, 'utf8').replace(/^\uFEFF/, ''));
  assert.equal(receipt.sourceHead, fixture.head);
  assert.deepEqual(receipt.verificationExecutables, { git, node, windowsPowerShell: powershell });
  assert.deepEqual(receipt.passedSuites, [backendTest, gatewayTest]);
  assert.equal(receipt.productionIntegrationExercised, false);
});

test('Windows recovery verifier refuses missing dependency and leaves no success receipt', { skip: !windows }, t => {
  const fixture = createFixture(t);
  fs.unlinkSync(path.join(fixture.root, backend));
  fixture.gitRun('add', '--all');
  fixture.gitRun('commit', '--quiet', '-m', 'Remove dependency from disposable fixture');
  const result = run(powershell, ['-NoProfile', '-NonInteractive', '-File', path.join(fixture.root, verifier), '-TestOnly'], fixture.root, { ...process.env, LOCALAPPDATA: fixture.store });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Missing tracked source file/);
  assert.deepEqual(fs.readdirSync(path.join(fixture.store, 'Stephanos', 'BattleBridgeRecoveryLifeboat')), []);
});

test('Windows recovery verifier rejects an alternate PowerShell host before source proof', { skip: !windows || !alternateShell }, t => {
  const fixture = createFixture(t);
  const result = run(alternateShell, ['-NoProfile', '-NonInteractive', '-File', path.join(fixture.root, verifier), '-TestOnly'], fixture.root, { ...process.env, LOCALAPPDATA: fixture.store });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /requires canonical Windows PowerShell/);
  assert.deepEqual(fs.readdirSync(path.join(fixture.store, 'Stephanos', 'BattleBridgeRecoveryLifeboat')), []);
});
