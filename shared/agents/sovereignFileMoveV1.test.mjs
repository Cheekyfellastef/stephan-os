import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { readFileSync } from 'node:fs';
import { mkdtemp, mkdir, writeFile, readFile, lstat, link, symlink, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import {
  runSovereignFileMoveV1 as move, validateSovereignFileMoveArgumentsV1 as validate,
  SOVEREIGN_FILE_MOVE_SCHEMA_V1 as SCHEMA, SOVEREIGN_FILE_MOVE_HASH_SEMANTICS_V1 as HASH_SEMANTICS,
  SOVEREIGN_FILE_MOVE_LIMITS_V1 as LIMITS,
} from './sovereignFileMoveV1.mjs';

const digest = value => createHash('sha256').update(value).digest('hex');
const PAYLOAD = 'file to rename';
const REQUEST = Object.freeze({ source: 'C:\\repo\\from.txt', destination: 'C:\\repo\\to.txt', expectedSha256: digest(PAYLOAD) });
const POWERSHELL = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
function good(request = REQUEST, overrides = {}) {
  return { schemaVersion: SCHEMA, ok: true, source: request.source, destination: request.destination,
    identity: '12345678:0000000000000042', sourceParentIdentity: '12345678:0000000000000010',
    destinationParentIdentity: '12345678:0000000000000010', sha256: request.expectedSha256,
    bytes: Buffer.byteLength(PAYLOAD), bytesRead: Buffer.byteLength(PAYLOAD) * 2, durationMs: 1,
    moved: true, atomicRename: true, overwritten: false, sameParent: true, filesystem: 'NTFS',
    mutationState: 'MOVED', mutationAttempted: true, stage: 'POSTCONDITION',
    hashSemantics: HASH_SEMANTICS, mappedWriterExclusionProven: false, retryAllowed: false, ...overrides };
}
function refused(overrides = {}) {
  return { schemaVersion: SCHEMA, ok: false, source: REQUEST.source, destination: REQUEST.destination,
    identity: null, blocker: 'SOVEREIGN_MOVE_HASH_MISMATCH', mutationState: 'NOT_STARTED',
    mutationAttempted: false, stage: 'PRECONDITION', hashSemantics: HASH_SEMANTICS,
    mappedWriterExclusionProven: false, retryAllowed: false, ...overrides };
}
function fixture(onInput, { autoClose = true, pid = 43210 } = {}) {
  const child = new EventEmitter(); child.pid = pid; child.killCount = 0;
  child.stdin = new PassThrough(); child.stdout = new PassThrough(); child.stderr = new PassThrough();
  const input = [];
  child.stdin.on('data', chunk => input.push(Buffer.from(chunk)));
  child.stdin.on('finish', () => queueMicrotask(() => onInput(JSON.parse(Buffer.concat(input).toString('utf8')), child)));
  child.kill = () => { child.killCount++; if (autoClose) queueMicrotask(() => child.emit('close', null, 'SIGTERM')); return true; };
  return child;
}
function terminal(receipt, status = 0, signal = null, stderr = '') {
  return fixture((input, child) => {
    if (stderr) child.stderr.write(stderr);
    child.stdout.write(typeof receipt === 'string' ? receipt : JSON.stringify(receipt));
    child.emit('close', status, signal);
  });
}
async function keepAlive(promise) {
  const timer = setTimeout(() => {}, 5000);
  try { return await promise; } finally { clearTimeout(timer); }
}

test('the literal pair and required digest are validated before native launch', async () => {
  assert.deepEqual(validate(REQUEST), { ok: true, args: REQUEST });
  assert.equal(validate({ ...REQUEST, source: 'c:\\REPO\\from.txt' }).ok, true);
  let getterCalls = 0;
  const accessor = { ...REQUEST }; Object.defineProperty(accessor, 'source', { get() { getterCalls++; return REQUEST.source; } });
  for (const raw of [undefined, null, [], 'move', {}, { ...REQUEST, expectedSha256: undefined },
    { ...REQUEST, expectedSha256: 'F'.repeat(64) }, { ...REQUEST, expectedSha256: '0'.repeat(63) },
    { ...REQUEST, expectedSha256: `${REQUEST.expectedSha256}\n` },
    { ...REQUEST, nativeSource: 'caller code' }, { ...REQUEST, overwrite: true },
    { ...REQUEST, platform: 'win32' }, Object.assign(Object.create({}), REQUEST), accessor]) {
    let calls = 0;
    const result = await move(raw, { platform: 'win32', spawnFn() { calls++; throw new Error('unexpected'); } });
    assert.equal(result.ok, false); assert.equal(result.mutationState, 'NOT_STARTED'); assert.equal(calls, 0);
  }
  assert.equal(getterCalls, 0);
});

test('aliases, sensitive locations, traversal, UNC, ADS and incomplete move scope are refused', () => {
  const invalid = [null, 4, '', 'relative', 'C:relative', 'C:\\', '\\\\host\\share\\a.txt',
    '\\\\?\\C:\\repo\\a.txt', 'C:/repo/a.txt', ' C:\\repo\\a.txt', 'C:\\repo\\a.txt ',
    'C:\\repo\\a.txt.', 'C:\\repo\\a.txt\ufeff', 'C:\\repo\\a.txt\u00a0', 'C:\\repo\\a.txt\n',
    'C:\\repo\\unpaired-\ud800.txt', 'C:\\repo\\unpaired-\udfff.txt', 'C:\\repo\\bad-\ud800x\udfff.txt',
    'C:\\repo\\..\\a.txt', 'C:\\repo\\.\\a.txt', 'C:\\repo\\a.txt:stream',
    'C:\\repo\\PROGRA~1\\a.txt', 'C:\\repo\\CON', 'C:\\repo\\CONIN$', 'C:\\repo\\LPT².txt',
    'C:\\repo\\a|b.txt', 'C:\\repo\\a*.txt', 'C:\\repo\\' + 'x'.repeat(256),
    'C:\\' + 'a\\'.repeat(65) + 'f', 'C:\\' + 'long\\'.repeat(300) + 'f'];
  const excluded = ['C:\\Windows\\a.txt', 'C:\\Users\\me\\AppData\\a.txt', 'C:\\repo\\.git\\index',
    'C:\\repo\\node_modules\\a.txt', 'C:\\repo\\.env', 'C:\\repo\\id_rsa',
    'C:\\repo\\credentials.json', 'C:\\repo\\private.pem', 'C:\\repo\\tokens.json'];
  for (const path of [...invalid, ...excluded]) {
    for (const field of ['source', 'destination']) assert.equal(validate({ ...REQUEST, [field]: path }).ok, false, String(path));
  }
  for (const destination of ['C:\\repo\\from.txt', 'c:\\REPO\\FROM.TXT'])
    assert.equal(validate({ ...REQUEST, destination }).blocker, 'SOVEREIGN_MOVE_SAME_PATH_OR_CASE_ALIAS');
  for (const destination of ['C:\\other\\to.txt', 'D:\\repo\\to.txt'])
    assert.equal(validate({ ...REQUEST, destination }).blocker, 'SOVEREIGN_MOVE_CROSS_DIRECTORY_UNQUALIFIED');
});

test('captured and hashed helper bytes receive literal data through a minimal private child environment', async () => {
  const request = { ...REQUEST, source: 'C:\\repo\\literal $(Get-Date); name.txt', destination: 'C:\\repo\\José-测试-🚀.txt' };
  let invocation, input;
  const result = await move(request, { platform: 'win32',
    environment: { ...process.env, NODE_OPTIONS: '--require private.js', PSModulePath: 'C:\\untrusted' },
    spawnFn: (...args) => { invocation = args; return fixture((value, child) => {
      input = value; child.stdout.write(JSON.stringify(good(request))); child.emit('close', 0, null);
    }); } });
  assert.equal(result.ok, true); assert.equal(result.mutationState, 'MOVED'); assert.equal(Object.isFrozen(result), true);
  const [executable, args, settings] = invocation;
  assert.equal(executable, POWERSHELL); assert.equal(settings.shell, false); assert.equal(settings.windowsHide, true);
  assert.equal(settings.env.NODE_OPTIONS, undefined);
  assert.equal(settings.env.PSModulePath, 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\Modules');
  assert.deepEqual(settings.stdio, ['pipe', 'pipe', 'pipe']);
  assert.equal(Buffer.from(args.at(-1), 'base64').toString('utf16le'), readFileSync(new URL('../../scripts/windows/sovereign-move-file.ps1', import.meta.url), 'utf8'));
  assert.deepEqual(Object.keys(input).sort(), ['destination', 'expectedSha256', 'nativeSource', 'source']);
  assert.equal(input.source, request.source); assert.equal(input.destination, request.destination);
  assert.equal(input.nativeSource, readFileSync(new URL('../../scripts/windows/SovereignFileMoveV1.cs', import.meta.url), 'utf8'));
  assert.equal(result.hashSemantics, HASH_SEMANTICS); assert.equal(result.mappedWriterExclusionProven, false);
  assert.equal(result.retryAllowed, false);
});

test('replaced helper bytes, unsupported platform and already-cancelled requests cannot launch a mutation', async () => {
  for (const extension of ['.cs', '.ps1']) {
    let calls = 0;
    const result = await move(REQUEST, { platform: 'win32',
      readFileSyncFn: path => String(path).endsWith(extension) ? Buffer.from('changed') : readFileSync(path),
      spawnFn() { calls++; } });
    assert.equal(result.blocker, 'SOVEREIGN_MOVE_SOURCE_MISMATCH'); assert.equal(result.mutationState, 'NOT_STARTED'); assert.equal(calls, 0);
  }
  assert.equal((await move(REQUEST, { platform: 'linux' })).blocker, 'SOVEREIGN_MOVE_WINDOWS_REQUIRED');
  assert.equal((await move(REQUEST, { platform: 'win32', readFileSyncFn() { throw new Error('private'); } })).blocker, 'SOVEREIGN_MOVE_SOURCE_UNAVAILABLE');
  const controller = new AbortController(); controller.abort();
  let calls = 0;
  const aborted = await move(REQUEST, { platform: 'win32', signal: controller.signal, spawnFn() { calls++; } });
  assert.equal(aborted.blocker, 'SOVEREIGN_MOVE_CANCELLED'); assert.equal(aborted.mutationState, 'NOT_STARTED'); assert.equal(calls, 0);
});

test('native precondition refusals and ambiguous post-mutation failures remain distinct and private', async () => {
  const before = await move(REQUEST, { platform: 'win32', spawnFn: () => terminal(refused(), 2, null, 'private diagnostic content') });
  assert.equal(before.mutationState, 'NOT_STARTED'); assert.equal(before.blocker, 'SOVEREIGN_MOVE_HASH_MISMATCH');
  const after = await move(REQUEST, { platform: 'win32', spawnFn: () => terminal(refused({
    blocker: 'SOVEREIGN_MOVE_POSTCONDITION_UNPROVEN', mutationState: 'UNKNOWN', mutationAttempted: true,
    stage: 'POSTCONDITION', identity: good().identity,
  }), 2) });
  assert.equal(after.mutationState, 'UNKNOWN'); assert.equal(after.stage, 'POSTCONDITION');
  assert.equal(after.identity, good().identity); assert.equal(after.mutationAttempted, true); assert.equal(after.retryAllowed, false);
  assert.doesNotMatch(JSON.stringify(before), /private diagnostic/);
});

test('wrong identities, optimistic hashes and malformed or lost receipts never become MOVED', async () => {
  const mutations = [
    { source: 'C:\\repo\\other.txt' }, { destination: 'C:\\repo\\other.txt' }, { sha256: 'f'.repeat(64) },
    { sameParent: false }, { atomicRename: false }, { overwritten: true }, { filesystem: 'ReFS' },
    { identity: '' }, { identity: 'aaaaaaaa:0000000000000042' }, { destinationParentIdentity: '12345678:0000000000000011' },
    { bytes: LIMITS.fileBytes + 1 }, { bytesRead: 0 }, { durationMs: LIMITS.nativeMs + 1 },
    { hashSemantics: 'ATOMIC_CONTENT_CAS' }, { mappedWriterExclusionProven: true }, { retryAllowed: true },
    { mutationAttempted: false }, { stage: 'PRECONDITION' }, { content: 'private file contents' },
  ];
  for (const override of mutations) {
    const result = await move(REQUEST, { platform: 'win32', spawnFn: () => terminal(good(REQUEST, override)) });
    assert.equal(result.ok, false, JSON.stringify(override)); assert.equal(result.mutationState, 'UNKNOWN');
    assert.equal(result.blocker, 'SOVEREIGN_MOVE_RECEIPT_INVALID'); assert.equal(result.retryAllowed, false);
    assert.doesNotMatch(JSON.stringify(result), /private file contents/);
  }
  for (const [body, status, signal] of [
    ['malformed private terminal', 0, null], [good(), null, null], [good(), 0, 'SIGTERM'], [good(), 2, null],
    [refused({ stage: 'POSTCONDITION' }), 2, null], [refused(), 0, null],
    [refused({ blocker: `SOVEREIGN_MOVE_${'X'.repeat(10000)}` }), 2, null],
  ]) {
    const result = await move(REQUEST, { platform: 'win32', spawnFn: () => terminal(body, status, signal) });
    assert.equal(result.mutationState, 'UNKNOWN'); assert.equal(result.retryAllowed, false);
    assert.ok(JSON.stringify(result).length < 2000); assert.doesNotMatch(JSON.stringify(result), /private terminal/);
  }
});

test('pre-spawn failure is known; a throwing launcher or post-spawn error cannot prove no mutation', async () => {
  const absent = await move(REQUEST, { platform: 'win32', spawnFn() {
    const child = fixture(() => {}, { pid: null });
    queueMicrotask(() => child.emit('error', new Error('private executable path'))); return child;
  } });
  assert.equal(absent.mutationState, 'NOT_STARTED'); assert.equal(absent.blocker, 'SOVEREIGN_MOVE_SPAWN_FAILED');
  // A fresh module instance isolates the intentionally permanent unknown-child
  // admission hold; the production module must not silently release that hold.
  const isolated = await import(`./sovereignFileMoveV1.mjs?opaque-spawn=${Date.now()}`);
  const thrown = await isolated.runSovereignFileMoveV1(REQUEST, { platform: 'win32', spawnFn() { throw new Error('private launcher error'); } });
  assert.equal(thrown.mutationState, 'UNKNOWN');
  let retries = 0;
  const held = await isolated.runSovereignFileMoveV1(REQUEST, { platform: 'win32', spawnFn() { retries++; } });
  assert.equal(held.blocker, 'SOVEREIGN_MOVE_CAPACITY_HELD'); assert.equal(retries, 0);
  const after = await move(REQUEST, { platform: 'win32', spawnFn() { return fixture((input, child) => child.emit('error', new Error('private process error'))); } });
  assert.equal(after.mutationState, 'UNKNOWN'); assert.equal(after.blocker, 'SOVEREIGN_MOVE_PROCESS_ERROR');
  assert.doesNotMatch(JSON.stringify([absent, thrown, after]), /private/);
});

test('real Node pre-spawn null-stdio shape is observed without an unhandled setup failure', async () => {
  const result = await move(REQUEST, { platform: 'win32', spawnFn() {
    const child = new EventEmitter(); child.pid = undefined;
    child.stdin = null; child.stdout = null; child.stderr = null;
    child.kill = () => { throw new Error('must not kill an absent child'); };
    queueMicrotask(() => { const error = new Error('descriptor exhaustion'); error.code = 'EMFILE'; child.emit('error', error); child.emit('close', -24, null); });
    return child;
  } });
  assert.equal(result.blocker, 'SOVEREIGN_MOVE_SPAWN_FAILED'); assert.equal(result.mutationState, 'NOT_STARTED');
  assert.equal((await move(REQUEST, { platform: 'win32', spawnFn: () => terminal(good()) })).ok, true);
});

test('aborting during process setup never sends the mutation payload afterwards', async () => {
  const controller = new AbortController(); let child, payloads = 0;
  const result = await move(REQUEST, { platform: 'win32', signal: controller.signal, spawnFn() {
    child = fixture(() => { payloads++; }); controller.abort(); return child;
  } });
  assert.equal(result.blocker, 'SOVEREIGN_MOVE_CANCELLED'); assert.equal(result.mutationState, 'UNKNOWN');
  assert.equal(payloads, 0); assert.equal(child.stdin.writableEnded, false); assert.equal(child.killCount, 1);
});

test('post-spawn stream setup or stdin errors terminate boundedly and release only on close', async () => {
  for (const stage of ['stream', 'stdin']) {
    let child;
    const result = await move(REQUEST, { platform: 'win32', spawnFn() {
      child = fixture(() => {});
      if (stage === 'stream') child.stdout.on = () => { throw new Error('private setup error'); };
      else child.stdin.end = () => { throw new Error('private stdin error'); };
      return child;
    } });
    assert.equal(result.mutationState, 'UNKNOWN'); assert.equal(child.killCount, 1);
    assert.doesNotMatch(JSON.stringify(result), /private/);
    assert.equal((await move(REQUEST, { platform: 'win32', spawnFn: () => terminal(good()) })).ok, true);
  }
});

test('concurrent mutation admission remains held until actual close even after a bounded UNKNOWN cancellation', async () => {
  const controller = new AbortController(); let child, began;
  const started = new Promise(resolve => { began = resolve; });
  const first = move(REQUEST, { platform: 'win32', signal: controller.signal, terminationGraceMs: 10,
    spawnFn() { child = fixture(() => began(), { autoClose: false }); return child; } });
  await started;
  let otherSpawns = 0;
  assert.equal((await move(REQUEST, { platform: 'win32', spawnFn() { otherSpawns++; } })).blocker, 'SOVEREIGN_MOVE_CAPACITY_HELD');
  controller.abort();
  const result = await keepAlive(first);
  assert.equal(result.mutationState, 'UNKNOWN'); assert.equal(result.blocker, 'SOVEREIGN_MOVE_CANCELLED'); assert.equal(child.killCount, 1);
  assert.equal((await move(REQUEST, { platform: 'win32', spawnFn() { otherSpawns++; } })).blocker, 'SOVEREIGN_MOVE_CAPACITY_HELD');
  assert.equal(otherSpawns, 0);
  child.emit('close', null, 'SIGTERM');
  assert.equal((await move(REQUEST, { platform: 'win32', spawnFn: () => terminal(good()) })).ok, true);
});

test('run and output budgets terminate only the owned child and never certify an effect', async () => {
  let timed;
  const timeout = await keepAlive(move(REQUEST, { platform: 'win32', timeoutMs: 10, spawnFn() { timed = fixture(() => {}); return timed; } }));
  assert.equal(timeout.mutationState, 'UNKNOWN'); assert.equal(timeout.blocker, 'SOVEREIGN_MOVE_TIME_LIMIT'); assert.equal(timed.killCount, 1);
  for (const stream of ['stdout', 'stderr']) {
    let oversized;
    const result = await move(REQUEST, { platform: 'win32', spawnFn() {
      oversized = fixture((input, child) => child[stream].write(Buffer.alloc(LIMITS.outputBytes + 1, 65))); return oversized;
    } });
    assert.equal(result.mutationState, 'UNKNOWN'); assert.equal(result.blocker, 'SOVEREIGN_MOVE_OUTPUT_LIMIT');
    assert.equal(oversized.killCount, 1); assert.ok(JSON.stringify(result).length < 2000);
  }
});

const WINDOWS = { skip: process.platform !== 'win32', timeout: 90_000 };

test('fixed Windows move wrapper bounds stdin before JSON parsing and native compilation', () => {
  const ps = readFileSync(new URL('../../scripts/windows/sovereign-move-file.ps1', import.meta.url), 'utf8');
  assert.doesNotMatch(ps, /\[Console\]::In\.ReadToEnd\(\)/);
  assert.match(ps, /\$inputLimit = 131072/);
  assert.match(ps, /\$reader\.Read\(\$buffer, 0, \[Math\]::Min\(\$buffer\.Length, \$remaining\)\)/);
  assert.match(ps, /if \(\$builder\.Length -gt \$inputLimit\) \{ throw 'SOVEREIGN_MOVE_REQUEST_INVALID' \}/);
  assert.ok(ps.indexOf('$reader.Read(') < ps.indexOf('| ConvertFrom-Json'));
});

test('real Windows oversized move stdin is refused pre-mutation without native compilation', WINDOWS, () => {
  const script = fileURLToPath(new URL('../../scripts/windows/sovereign-move-file.ps1', import.meta.url));
  // No valid request or native helper is supplied, so oversized data must
  // be rejected before JSON parsing or Add-Type is ever reached.
  const run = spawnSync(POWERSHELL, ['-NoProfile', '-NonInteractive', '-EncodedCommand',
    Buffer.from(readFileSync(script, 'utf8'), 'utf16le').toString('base64')], {
    input: ' '.repeat(131073), encoding: 'utf8', windowsHide: true,
    timeout: 20_000, maxBuffer: 65536,
  });
  assert.equal(run.error, undefined);
  assert.equal(run.status, 2, run.stderr);
  const response = JSON.parse(run.stdout.trim());
  assert.equal(response.ok, false);
  assert.equal(response.blocker, 'SOVEREIGN_MOVE_REQUEST_INVALID');
  assert.equal(response.mutationState, 'NOT_STARTED');
  assert.equal(response.mutationAttempted, false);
  assert.equal(response.retryAllowed, false);
});

async function withDirectory(run) {
  const root = await mkdtemp(join(homedir(), 'sovereign-file-move-'));
  try { return await run(root); } finally { await rm(root, { recursive: true, force: true }); }
}
function nativeFixture(program, data) {
  const source = readFileSync(new URL('../../scripts/windows/SovereignFileMoveV1.cs', import.meta.url), 'utf8');
  const input = String.raw`
$ErrorActionPreference='Stop'
[Console]::InputEncoding=New-Object Text.UTF8Encoding($false,$true)
[Console]::OutputEncoding=New-Object Text.UTF8Encoding($false,$true)
$r=[Console]::In.ReadToEnd()|ConvertFrom-Json
Add-Type -TypeDefinition $r.nativeSource
` + program;
  const terminal = spawnSync(POWERSHELL, ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(input, 'utf16le').toString('base64')],
    { input: JSON.stringify({ ...data, nativeSource: source }), encoding: 'utf8', windowsHide: true, timeout: 30_000, maxBuffer: 65_536 });
  assert.equal(terminal.status, 0, JSON.stringify({ error: terminal.error?.code, stdout: terminal.stdout, stderr: terminal.stderr }));
  return JSON.parse(terminal.stdout.trim());
}

test('Windows native admission accepts literal valid paths and rejects boundary BOM across cultures', WINDOWS, () => {
  const ciSource = 'C:\\Users\\runneradmin\\sovereign-file-move-kwUPHk\\from-0.txt';
  const ciDestination = 'C:\\Users\\runneradmin\\sovereign-file-move-kwUPHk\\José-测试-🚀-0.txt';
  const valid = [
    { name: 'exact-ci-unicode', source: ciSource, destination: ciDestination },
    { name: 'ascii', source: REQUEST.source, destination: REQUEST.destination },
    { name: 'unicode-parent', source: 'C:\\SovereignFixture\\José-测试-🚀\\from.txt', destination: 'C:\\SovereignFixture\\José-测试-🚀\\to.txt' },
  ];
  const invalid = ['source', 'destination'].flatMap(field => ['prefix', 'suffix'].map(boundary => ({
    name: `${field}-${boundary}`, source: ciSource, destination: ciDestination,
    [field]: boundary === 'prefix' ? `\ufeff${field === 'source' ? ciSource : ciDestination}`
      : `${field === 'source' ? ciSource : ciDestination}\ufeff`,
  })));
  const proof = nativeFixture(String.raw`
$prior=[Threading.Thread]::CurrentThread.CurrentCulture
$checks=@()
try {
 foreach($cultureName in @('en-US','tr-TR')) {
  [Threading.Thread]::CurrentThread.CurrentCulture=[Globalization.CultureInfo]::GetCultureInfo($cultureName)
  foreach($pair in $r.valid) {
   $admitted=$true
   try {[SovereignFileMoveV1]::ValidateRequest($pair.source,$pair.destination,$r.expectedSha256)} catch {$admitted=$false}
   $checks+=@{culture=$cultureName;name=$pair.name;kind='valid';admitted=$admitted}
  }
  foreach($pair in $r.invalid) {
   $pathRefused=$false
   try {[SovereignFileMoveV1]::ValidateRequest($pair.source,$pair.destination,$r.expectedSha256)} catch {
    $cause=$_.Exception
    while($null -ne $cause.InnerException){$cause=$cause.InnerException}
    $pathRefused=$cause.Message -ceq 'SOVEREIGN_MOVE_PATH_INVALID'
   }
   $checks+=@{culture=$cultureName;name=$pair.name;kind='invalid';pathRefused=$pathRefused}
  }
 }
} finally {[Threading.Thread]::CurrentThread.CurrentCulture=$prior}
@{checks=$checks}|ConvertTo-Json -Compress -Depth 5
`, { valid, invalid, expectedSha256: REQUEST.expectedSha256 });
  assert.equal(proof.checks.length, (valid.length + invalid.length) * 2);
  for (const check of proof.checks) assert.equal(check.kind === 'valid' ? check.admitted : check.pathRefused, true, JSON.stringify(check));
});

test('Windows fixed native helper renames Unicode and empty files without copying or exposing contents', WINDOWS, async () => {
  await withDirectory(async root => {
    for (const [index, content] of [Buffer.from('private-canary\0binary'), Buffer.alloc(0)].entries()) {
      const source = join(root, `from-${index}.txt`), destination = join(root, `José-测试-🚀-${index}.txt`);
      await writeFile(source, content);
      const result = await move({ source, destination, expectedSha256: digest(content) });
      assert.equal(result.ok, true, JSON.stringify(result)); assert.equal(result.mutationState, 'MOVED');
      assert.equal(result.sameParent, true); assert.equal(result.atomicRename, true); assert.equal(result.overwritten, false);
      assert.equal(result.bytes, content.length); assert.equal(result.bytesRead, content.length * 2);
      assert.equal(result.sha256, digest(content)); assert.equal(result.sourceParentIdentity, result.destinationParentIdentity);
      assert.equal(result.hashSemantics, HASH_SEMANTICS); assert.equal(result.mappedWriterExclusionProven, false);
      assert.doesNotMatch(JSON.stringify(result), /private-canary/);
      assert.deepEqual(await readFile(destination), content); await assert.rejects(lstat(source), { code: 'ENOENT' });
    }
  });
});

test('Windows pre-existing destinations and wrong source hashes leave both names unchanged', WINDOWS, async () => {
  await withDirectory(async root => {
    const source = join(root, 'source.txt'), destination = join(root, 'existing.txt');
    await writeFile(source, 'source'); await writeFile(destination, 'destination');
    const exists = await move({ source, destination, expectedSha256: digest('source') });
    assert.equal(exists.ok, false); assert.equal(exists.mutationState, 'NOT_STARTED'); assert.equal(exists.blocker, 'SOVEREIGN_MOVE_TARGET_EXISTS');
    assert.equal(await readFile(source, 'utf8'), 'source'); assert.equal(await readFile(destination, 'utf8'), 'destination');
    const absent = join(root, 'absent.txt');
    const mismatch = await move({ source, destination: absent, expectedSha256: digest('wrong') });
    assert.equal(mismatch.mutationState, 'NOT_STARTED'); assert.equal(mismatch.blocker, 'SOVEREIGN_MOVE_HASH_MISMATCH');
    assert.equal(await readFile(source, 'utf8'), 'source'); await assert.rejects(lstat(absent), { code: 'ENOENT' });
  });
});

test('Windows kernel no-replace refuses a destination created after the source and parent were retained', WINDOWS, async () => {
  await withDirectory(async root => {
    const source = join(root, 'source.txt'), destination = join(root, 'raced.txt');
    await writeFile(source, 'source');
    const proof = nativeFixture(String.raw`
$scope=New-Object SovereignFileMoveV1 -ArgumentList $r.source,$r.destination,$r.expectedSha256
try {
 [IO.File]::WriteAllText($r.destination,'racer')
 $refused=$false
 try {$scope.Move()|Out-Null} catch {$refused=$true}
 @{refused=$refused;attempted=$scope.MutationAttempted;stage=$scope.Stage;identity=$scope.Identity}|ConvertTo-Json -Compress
} finally {$scope.Dispose()}
`, { source, destination, expectedSha256: digest('source') });
    assert.equal(proof.refused, true); assert.equal(proof.attempted, true); assert.equal(proof.stage, 'NATIVE_RENAME');
    assert.equal(await readFile(source, 'utf8'), 'source'); assert.equal(await readFile(destination, 'utf8'), 'racer');
  });
});

test('Windows captured source and parent handles reject substitution and ordinary writers through the rename', WINDOWS, async () => {
  await withDirectory(async root => {
    const parent = join(root, 'parent'); await mkdir(parent);
    const source = join(parent, 'source.txt'), destination = join(parent, 'renamed.txt'); await writeFile(source, 'source');
    const proof = nativeFixture(String.raw`
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles;
public static class FileMoveWriterFixture {
 [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]
 static extern SafeFileHandle CreateFileW(string p,uint a,uint s,IntPtr x,uint c,uint f,IntPtr t);
 public static SafeFileHandle Write(string p) {return CreateFileW(p,0x40000000,7,IntPtr.Zero,3,0x02200000,IntPtr.Zero);}
}
'@
$scope=New-Object SovereignFileMoveV1 -ArgumentList $r.source,$r.destination,$r.expectedSha256
try {
 $parentRenameDenied=$false
 try {[IO.Directory]::Move($r.parent,($r.parent+'-changed'))} catch {$parentRenameDenied=$true}
 $sourceRenameDenied=$false
 try {[IO.File]::Move($r.source,($r.source+'.changed'))} catch {$sourceRenameDenied=$true}
 $writer=[FileMoveWriterFixture]::Write($r.parent)
 try {$parentWriteDenied=$writer.IsInvalid} finally {$writer.Dispose()}
 $writer=[FileMoveWriterFixture]::Write($r.source)
 try {$sourceWriteDenied=$writer.IsInvalid} finally {$writer.Dispose()}
 $result=$scope.Move()
 $reuseDenied=$false
 try {$scope.Move()|Out-Null} catch {$reuseDenied=$true}
} finally {$scope.Dispose()}
$writer=[FileMoveWriterFixture]::Write($r.destination)
try {
 $writerAfterRelease=-not $writer.IsInvalid
 $preexistingWriterDenied=$false
 try {$other=New-Object SovereignFileMoveV1 -ArgumentList $r.destination,$r.source,$r.expectedSha256;$other.Dispose()}
 catch {$preexistingWriterDenied=$true}
} finally {$writer.Dispose()}
@{parentRenameDenied=$parentRenameDenied;sourceRenameDenied=$sourceRenameDenied;parentWriteDenied=$parentWriteDenied;
sourceWriteDenied=$sourceWriteDenied;writerAfterRelease=$writerAfterRelease;preexistingWriterDenied=$preexistingWriterDenied;
reuseDenied=$reuseDenied;moved=$result.moved;identity=$result.identity}|ConvertTo-Json -Compress
`, { parent, source, destination, expectedSha256: digest('source') });
    for (const key of ['parentRenameDenied', 'sourceRenameDenied', 'parentWriteDenied', 'sourceWriteDenied',
      'writerAfterRelease', 'preexistingWriterDenied', 'reuseDenied', 'moved']) assert.equal(proof[key], true, JSON.stringify(proof));
    assert.equal(await readFile(destination, 'utf8'), 'source'); await assert.rejects(lstat(source), { code: 'ENOENT' });
  });
});

test('Windows nonregular files, hard links, junction parents and oversized input cannot enter mutation', WINDOWS, async () => {
  await withDirectory(async root => {
    const folder = join(root, 'folder'); await mkdir(folder);
    const directory = await move({ source: folder, destination: join(root, 'folder-renamed'), expectedSha256: digest('') });
    assert.equal(directory.ok, false); assert.equal(directory.mutationState, 'NOT_STARTED'); assert.equal((await lstat(folder)).isDirectory(), true);
    const original = join(root, 'original.txt'), hard = join(root, 'hard.txt'); await writeFile(original, 'private-canary'); await link(original, hard);
    const linked = await move({ source: hard, destination: join(root, 'hard-renamed.txt'), expectedSha256: digest('private-canary') });
    assert.equal(linked.blocker, 'SOVEREIGN_MOVE_HARD_LINK_REJECTED'); assert.equal(linked.mutationState, 'NOT_STARTED');
    const outside = join(root, 'outside'); await mkdir(outside); await writeFile(join(outside, 'source.txt'), 'outside');
    const junction = join(root, 'junction'); await symlink(outside, junction, 'junction');
    const redirected = await move({ source: join(junction, 'source.txt'), destination: join(junction, 'renamed.txt'), expectedSha256: digest('outside') });
    assert.equal(redirected.ok, false); assert.equal(redirected.mutationState, 'NOT_STARTED');
    assert.equal(await readFile(join(outside, 'source.txt'), 'utf8'), 'outside'); await assert.rejects(lstat(join(outside, 'renamed.txt')), { code: 'ENOENT' });
    const large = join(root, 'large.dat'); const bytes = Buffer.alloc(LIMITS.fileBytes + 1); await writeFile(large, bytes);
    const bounded = await move({ source: large, destination: join(root, 'large-renamed.dat'), expectedSha256: digest(bytes) });
    assert.equal(bounded.blocker, 'SOVEREIGN_MOVE_FILE_SIZE_LIMIT'); assert.equal(bounded.mutationState, 'NOT_STARTED');
    assert.equal((await lstat(large)).size, bytes.length);
  });
});

test('Windows default native validation independently refuses cross-directory and case-only requests', WINDOWS, async () => {
  await withDirectory(async root => {
    const other = join(root, 'other'); await mkdir(other);
    const source = join(root, 'source.txt'); await writeFile(source, 'source');
    const proof = nativeFixture(String.raw`
 $cross=$false;$alias=$false;$high=$false;$low=$false
try {$x=New-Object SovereignFileMoveV1 -ArgumentList $r.source,$r.destination,$r.expectedSha256;$x.Dispose()} catch {$cross=$true}
try {$x=New-Object SovereignFileMoveV1 -ArgumentList $r.source,($r.source.ToUpperInvariant()),$r.expectedSha256;$x.Dispose()} catch {$alias=$true}
try {[SovereignFileMoveV1]::ValidateRequest($r.source,($r.source+[char]0xd800),$r.expectedSha256)} catch {$high=$true}
try {[SovereignFileMoveV1]::ValidateRequest($r.source,($r.source+[char]0xdfff),$r.expectedSha256)} catch {$low=$true}
@{cross=$cross;alias=$alias;high=$high;low=$low}|ConvertTo-Json -Compress
`, { source, destination: join(other, 'destination.txt'), expectedSha256: digest('source') });
    assert.deepEqual(proof, { cross: true, alias: true, high: true, low: true }); assert.equal(await readFile(source, 'utf8'), 'source');
  });
});

test('a real Windows rename with a lost terminal is UNKNOWN and is never replayed', WINDOWS, async () => {
  await withDirectory(async root => {
    const source = join(root, 'source.txt'), destination = join(root, 'renamed.txt'); await writeFile(source, 'source');
    let spawns = 0;
    const result = await move({ source, destination, expectedSha256: digest('source') }, { spawnFn(...args) {
      spawns++; const child = spawn(...args);
      // Corrupt only the test transport after the actual fixed helper runs.
      // This does not retry or alter any native mutation code.
      child.stdout.on('data', chunk => chunk.fill(32)); return child;
    } });
    assert.equal(result.ok, false); assert.equal(result.mutationState, 'UNKNOWN'); assert.equal(result.retryAllowed, false);
    assert.equal(spawns, 1); assert.equal(await readFile(destination, 'utf8'), 'source'); await assert.rejects(lstat(source), { code: 'ENOENT' });
  });
});

const across = { ...REQUEST, destination: 'C:\\other\\from.txt', verifiedContentTransfer: true };
test('transfer requires explicit opt-in, matching leaf, different parents and same drive', () => {
  assert.deepEqual(validate(across), { ok: true, args: across });
  for (const change of [{ verifiedContentTransfer: 'true' }, { verifiedContentTransfer: false },
    { verifiedContentTransfer: undefined }, { destination: REQUEST.destination },
    { destination: 'D:\\other\\from.txt' }, { destination: 'C:\\other\\alias.txt' },
    { destination: 'C:\\Windows\\from.txt' }, { destination: 'C:\\other\\..\\from.txt' }])
    assert.equal(validate({ ...across, ...change }).ok, false);
  assert.equal(validate({ ...REQUEST, destination: across.destination }).ok, false);
});

test('transfer proof requires two distinct files and folders on one volume and truthful effects', async () => {
  const proof = good(across, { destinationParentIdentity: '12345678:0000000000000011',
    destinationIdentity: '12345678:0000000000000043', atomicRename: false, sameParent: false,
    destinationFlushed: true, sourceAbsent: true, metadataPreserved: false, bytesRead: 3 * PAYLOAD.length });
  for (const bad of [{ sourceAbsent: false }, { destinationFlushed: false }, { atomicRename: true },
    { sameParent: true }, { destinationParentIdentity: proof.sourceParentIdentity },
    { destinationIdentity: proof.identity }, { destinationIdentity: '99999999:0000000000000043' },
    { metadataPreserved: true }, { bytesRead: 2 * PAYLOAD.length }]) {
    const result = await move(across, { platform: 'win32', spawnFn: () => terminal({ ...proof, ...bad }) });
    assert.equal(result.mutationState, 'UNKNOWN'); assert.equal(result.retryAllowed, false);
  }
});

test('Windows transfers content only, including empty files, with verified source absence', WINDOWS, async () => {
  await withDirectory(async root => {
    const dir = join(root, 'target'); await mkdir(dir);
    for (const bytes of [Buffer.alloc(0), Buffer.from([0, 255, 17]), Buffer.alloc(LIMITS.fileBytes, 7)]) {
      const name = String(bytes.length) + '-\u00e9.txt';
      const source = join(root, name), destination = join(dir, name);
      await writeFile(source, bytes);
      const result = await move({ source, destination, expectedSha256: digest(bytes), verifiedContentTransfer: true });
      assert.equal(result.ok, true, JSON.stringify(result));
      assert.equal(result.atomicRename, false); assert.equal(result.sourceAbsent, true);
      assert.notEqual(result.identity, result.destinationIdentity);
      assert.equal(result.bytesRead, bytes.length * 3);
      assert.equal(digest(await readFile(destination)), digest(bytes));
      await assert.rejects(lstat(source), { code: 'ENOENT' });
    }
  });
});

test('Windows transfer refuses collisions, hard links, ADS, wrong hashes and junctions', WINDOWS, async () => {
  await withDirectory(async root => {
    const dir = join(root, 'target'); await mkdir(dir);
    const alias = join(root, 'alias'); await symlink(dir, alias, 'junction');
    for (const kind of ['collision', 'link', 'stream', 'hash', 'junction']) {
      const source = join(root, kind), destination = join(kind === 'junction' ? alias : dir, kind);
      await writeFile(source, PAYLOAD);
      if (kind === 'link') await link(source, join(root, 'another'));
      if (kind === 'collision') await writeFile(destination, 'keep');
      if (kind === 'stream') await writeFile(source + ':extra', 'keep');
      const result = await move({ source, destination, verifiedContentTransfer: true,
        expectedSha256: digest(kind === 'hash' ? 'wrong' : PAYLOAD) });
      assert.equal(result.mutationState, 'NOT_STARTED', JSON.stringify(result));
      assert.equal(await readFile(source, 'utf8'), PAYLOAD);
      if (kind === 'stream') assert.equal(await readFile(source + ':extra', 'utf8'), 'keep');
      if (kind === 'collision') assert.equal(await readFile(destination, 'utf8'), 'keep');
      else await assert.rejects(lstat(destination), { code: 'ENOENT' });
    }
  });
});

test('Windows transfer retains destination pin and never replaces a late arrival', WINDOWS, async () => {
  await withDirectory(async root => {
    const dir = join(root, 'target'); await mkdir(dir);
    const source = join(root, 'x.txt'), destination = join(dir, 'x.txt');
    await writeFile(source, PAYLOAD);
    const proof = nativeFixture(String.raw`
$scope=[SovereignFileMoveV1]::new($r.source,$r.destination,$r.expectedSha256,$true)
try {
 $held=$false
 try {[IO.Directory]::Move($r.dir,($r.dir+'-other'))} catch {$held=$true}
 [IO.File]::WriteAllText($r.destination,'keep')
 $refused=$false
 try {$scope.Move()|Out-Null} catch {$refused=$true}
 @{held=$held;refused=$refused;stage=$scope.Stage}|ConvertTo-Json -Compress
} finally {$scope.Dispose()}
`, { source, destination, dir, expectedSha256: digest(PAYLOAD) });
    assert.deepEqual(proof, { held: true, refused: true, stage: 'CREATE_COPY' });
    assert.equal(await readFile(source, 'utf8'), PAYLOAD);
    assert.equal(await readFile(destination, 'utf8'), 'keep');
  });
});

test('a lost Windows transfer receipt remains UNKNOWN without a second attempt', WINDOWS, async () => {
  await withDirectory(async root => {
    const dir = join(root, 'target'); await mkdir(dir);
    const source = join(root, 'transfer.txt'), destination = join(dir, 'transfer.txt');
    await writeFile(source, PAYLOAD);
    let calls = 0;
    const result = await move({ source, destination, expectedSha256: digest(PAYLOAD), verifiedContentTransfer: true },
      { spawnFn(...args) {
        calls++; const child = spawn(...args);
        child.stdout.on('data', chunk => chunk.fill(32)); return child;
      } });
    assert.equal(calls, 1); assert.equal(result.mutationState, 'UNKNOWN'); assert.equal(result.retryAllowed, false);
    assert.equal(await readFile(destination, 'utf8'), PAYLOAD);
    await assert.rejects(lstat(source), { code: 'ENOENT' });
  });
});

// Private Windows interruption controls. Production C#/PowerShell are byte
// pinned and unchanged. Only this test's child receives an instrumented copy;
// a checkpoint cannot be selected via the real private move arguments.
const TRANSFER_NATIVE_SHA = '589e7593a274811102d788f137a3953c497ce266e7ac30de8e07663a22ee15b9';
const TRANSFER_SCRIPT_SHA = '3ab70cd9aef575650851f69f72284bf933ec5e7a35a9e60c817ed967cb5879ca';
const TRANSFER_CHECKPOINTS = Object.freeze({
  CREATED_EMPTY: Object.freeze({
    anchor: '            Budget();\n            if (data.Length > 0 && (!WriteFile(target, data,',
    insertAt: 'before', expected: 'empty',
  }),
  // This one fixture-only short write proves preservation of a genuinely
  // partial new target; it is not an observation of the original single write.
  PARTIAL_FIXTURE_WRITE: Object.freeze({
    anchor: '            Budget();\n            if (data.Length > 0 && (!WriteFile(target, data,',
    insertAt: 'before', expected: 'partial', partial: true,
  }),
  VERIFIED_TARGET: Object.freeze({
    anchor: '            bytesRead += data.Length;\n            if (ObserveHash(original, sourceCanonical) != expectedHash)',
    insertAt: 'after-first-line', expected: 'both',
  }),
  BEFORE_DISPOSITION: Object.freeze({
    anchor: '            Stage = "RETIRE_SOURCE";\n            int disposition = 1;',
    insertAt: 'after-first-line', expected: 'both',
  }),
  AFTER_SOURCE_CLOSE: Object.freeze({
    anchor: '            source.Dispose();\n            Stage = "POSTCONDITION";',
    insertAt: 'after-first-line', expected: 'target-only',
  }),
});
function replaceUniqueTransferFixture(text, old, replacement) {
  assert.equal(text.split(old).length, 2, 'exact fixture anchor must occur once');
  return text.replace(old, replacement);
}
function transferFixtureSource(stage, original) {
  assert.ok(Object.hasOwn(TRANSFER_CHECKPOINTS, stage));
  assert.equal(digest(original), TRANSFER_NATIVE_SHA);
  const descriptor = TRANSFER_CHECKPOINTS[stage];
  const text = original.toString('utf8');
  assert.equal(Buffer.from(text, 'utf8').equals(original), true);
  // Keep the pause strictly in the fixture child. If the parent fails to
  // cancel at this boundary, abort this synthetic operation; never continue.
  const partial = descriptor.partial ? [
    '            byte[] prefix = new byte[data.Length / 2];',
    '            Array.Copy(data, prefix, prefix.Length);',
    '            if (!WriteFile(target, prefix, (uint)prefix.Length, out count, IntPtr.Zero) || count != prefix.Length)',
    '                throw new InvalidOperationException("FIXTURE_PARTIAL_WRITE_FAILED");',
    '            if (!FlushFileBuffers(target)) throw new InvalidOperationException("FIXTURE_PARTIAL_FLUSH_FAILED");',
  ].join('\n') + '\n' : '';
  const pause = partial + '            FixturePause("SOVEREIGN_TRANSFER_FIXTURE_CHECKPOINT:' + stage + '");\n';
  const pauseMethod = [
    '    static void FixturePause(string marker) {',
    '        Console.Error.WriteLine(marker); Console.Error.Flush();',
    '        System.Threading.Thread.Sleep(15000);',
    '        Console.Error.WriteLine("SOVEREIGN_TRANSFER_FIXTURE_FALLBACK"); Console.Error.Flush();',
    '        throw new InvalidOperationException("FIXTURE_CHECKPOINT_NOT_CANCELLED");',
    '    }',
    '',
  ].join('\n');
  const anchor = descriptor.anchor;
  const at = descriptor.insertAt === 'after-first-line' ? anchor.indexOf('\n') + 1 : 0;
  const instrumented = replaceUniqueTransferFixture(text, anchor, anchor.slice(0, at) + pause + anchor.slice(at));
  return replaceUniqueTransferFixture(instrumented, '    Receipt Transfer() {', pauseMethod + '    Receipt Transfer() {');
}

test('transfer interruption instrumentation is fixed, byte-pinned and fixture-only', () => {
  const original = readFileSync(new URL('../../scripts/windows/SovereignFileMoveV1.cs', import.meta.url));
  const script = readFileSync(new URL('../../scripts/windows/sovereign-move-file.ps1', import.meta.url));
  assert.equal(digest(script), TRANSFER_SCRIPT_SHA);
  for (const stage of Object.keys(TRANSFER_CHECKPOINTS)) {
    const instrumented = transferFixtureSource(stage, original);
    assert.notEqual(digest(instrumented), TRANSFER_NATIVE_SHA);
    assert.equal(instrumented.split('SOVEREIGN_TRANSFER_FIXTURE_CHECKPOINT:' + stage).length, 2);
    assert.equal(instrumented.includes('FIXTURE_PARTIAL_WRITE_FAILED'), stage === 'PARTIAL_FIXTURE_WRITE');
    assert.equal(instrumented.includes('FIXTURE_CHECKPOINT_NOT_CANCELLED'), true);
    assert.equal(instrumented.split('SOVEREIGN_TRANSFER_FIXTURE_FALLBACK').length, 2);
  }
  assert.throws(() => transferFixtureSource('UNKNOWN', original));
  assert.throws(() => transferFixtureSource('CREATED_EMPTY', Buffer.concat([original, Buffer.from(' ')])));
  assert.equal(digest(readFileSync(new URL('../../scripts/windows/SovereignFileMoveV1.cs', import.meta.url))), TRANSFER_NATIVE_SHA);
});

function observeTransferFixtureStderr(marker, abort) {
  let markerCount = 0, unexpectedMarker = false, fallback = false, overflow = false, buffered = '', stderrBytes = 0;
  const observeLine = line => {
    if (line === 'SOVEREIGN_TRANSFER_FIXTURE_FALLBACK') fallback = true;
    if (!line.startsWith('SOVEREIGN_TRANSFER_FIXTURE_CHECKPOINT:')) return;
    if (line !== marker) { unexpectedMarker = true; return; }
    markerCount++;
    if (markerCount === 1) abort();
  };
  return Object.freeze({
    ingest(chunk) {
      stderrBytes += chunk.length;
      if (stderrBytes > 16384) { overflow = true; return; }
      buffered += chunk.toString('utf8');
      let newline;
      while ((newline = buffered.indexOf('\n')) >= 0) {
        const line = buffered.slice(0, newline).replace(/\r$/, '');
        buffered = buffered.slice(newline + 1);
        observeLine(line);
      }
    },
    snapshot() {
      return { markerCount, unexpectedMarker, fallback, overflow,
        incomplete: buffered.includes('SOVEREIGN_TRANSFER_FIXTURE_') };
    },
  });
}
test('fixture cancellation parser counts all complete markers and rejects natural fallback or malformed terminal evidence', () => {
  const marker = 'SOVEREIGN_TRANSFER_FIXTURE_CHECKPOINT:CREATED_EMPTY';
  let aborts = 0;
  const observation = observeTransferFixtureStderr(marker, () => { aborts++; });
  const ingest = text => observation.ingest(Buffer.from(text));
  ingest(marker.slice(0, 12)); assert.equal(aborts, 0);
  ingest(marker.slice(12) + '\r\n'); assert.equal(aborts, 1);
  assert.equal(observation.snapshot().markerCount, 1);
  ingest(marker + '\n'); assert.equal(aborts, 1); assert.equal(observation.snapshot().markerCount, 2);
  ingest('SOVEREIGN_TRANSFER_FIXTURE_CHECKPOINT:OTHER\n');
  ingest('SOVEREIGN_TRANSFER_FIXTURE_FALLBACK\n');
  ingest(marker); // no complete line: no second abort
  assert.deepEqual(observation.snapshot(), { markerCount: 2,unexpectedMarker:true,fallback:true,overflow:false,incomplete:true });
  observation.ingest(Buffer.alloc(16385));
  assert.equal(observation.snapshot().overflow, true);
});

for (const stage of Object.keys(TRANSFER_CHECKPOINTS)) test('Windows interrupted transfer retains observed endpoint state: ' + stage, WINDOWS, async () => {
  const original = readFileSync(new URL('../../scripts/windows/SovereignFileMoveV1.cs', import.meta.url));
  const script = readFileSync(new URL('../../scripts/windows/sovereign-move-file.ps1', import.meta.url));
  assert.equal(digest(script), TRANSFER_SCRIPT_SHA);
  const bytes = Buffer.from('fixture-only content for interruption and recovery');
    // Do not use withDirectory: a failed/unknown fixture must not
    // automatically delete either endpoint. Clean only after observation.
    const root = await mkdtemp(join(homedir(), 'sovereign-transfer-interrupt-'));
    const targetDir = join(root, 'target'); await mkdir(targetDir);
    const rootBefore = await lstat(root, { bigint: true });
    const dirBefore = await lstat(targetDir, { bigint: true });
    const source = join(root, 'fixture.txt'), destination = join(targetDir, 'fixture.txt');
    await writeFile(source, bytes, { flag: 'wx' });
    const sourceBefore = await lstat(source, { bigint: true });
    const request = { source, destination, expectedSha256: digest(bytes), verifiedContentTransfer: true };
    const fixtureSource = transferFixtureSource(stage, original);
    const fixtureSha = digest(fixtureSource);
    const fixtureScript = replaceUniqueTransferFixture(script.toString('utf8'), TRANSFER_NATIVE_SHA, fixtureSha);
    const controller = new AbortController();
    const marker = 'SOVEREIGN_TRANSFER_FIXTURE_CHECKPOINT:' + stage;
    let calls = 0, observedInput = false, closePromise, killCount = 0, killReturned = false;
    const observation = observeTransferFixtureStderr(marker, () => controller.abort());
    const result = await move(request, { signal: controller.signal, spawnFn(executable, args, options) {
      calls++;
      // Fail closed before spawn if the real adapter no longer supplies the
      // exact pinned script. No arbitrary executable or path is accepted.
      assert.equal(executable, POWERSHELL);
      assert.equal(options.shell, false);
      assert.equal(Buffer.from(args.at(-1), 'base64').toString('utf16le'), script.toString('utf8'));
      const child = spawn(executable, [...args.slice(0, -1), Buffer.from(fixtureScript, 'utf16le').toString('base64')], options);
      closePromise = new Promise(resolve => child.once('close', (status, signal) => resolve({ status, signal })));
      const kill = child.kill.bind(child);
      child.kill = (...args) => {
        killCount++; killReturned = kill(...args); return killReturned;
      };
      const end = child.stdin.end.bind(child.stdin);
      child.stdin.end = input => {
        // Capture the real adapter payload exactly once. Replace only the
        // byte-pinned native source with this test's in-memory source copy.
        let captured;
        try { captured = JSON.parse(input); } catch { return end('{}'); }
        if (observedInput || !captured || typeof captured.nativeSource !== 'string' || digest(captured.nativeSource) !== TRANSFER_NATIVE_SHA
            || captured.source !== source || captured.destination !== destination
            || captured.expectedSha256 !== request.expectedSha256 || captured.verifiedContentTransfer !== true
            || Object.keys(captured).sort().join('|') !== 'destination|expectedSha256|nativeSource|source|verifiedContentTransfer')
          return end('{}');
        observedInput = true;
        return end(JSON.stringify({ ...captured, nativeSource: fixtureSource }));
      };
      child.stderr.on('data', chunk => observation.ingest(chunk));
      return child;
    } });
    assert.ok(closePromise, 'fixture process admitted');
    let closeTimer, terminal;
    try {
      terminal = await Promise.race([closePromise, new Promise((_, reject) => {
        closeTimer = setTimeout(() => reject(Error('FIXTURE_CLOSE_UNPROVEN')), 3000);
      })]);
    } finally { clearTimeout(closeTimer); } // Observe actual close; UNKNOWN alone is insufficient.
    assert.equal(observedInput, true);
    assert.equal(calls, 1);
    assert.deepEqual(observation.snapshot(), { markerCount:1,unexpectedMarker:false,fallback:false,overflow:false,incomplete:false });
    assert.equal(killCount, 1); assert.equal(killReturned, true);
    assert.deepEqual(terminal, { status: null, signal: 'SIGTERM' });
    assert.equal(result.ok, false); assert.equal(result.blocker, 'SOVEREIGN_MOVE_CANCELLED');
    assert.equal(result.mutationState, 'UNKNOWN'); assert.equal(result.retryAllowed, false);
    const expected = TRANSFER_CHECKPOINTS[stage].expected;
    const target = await readFile(destination);
    const observedTarget = await lstat(destination, { bigint: true });
    assert.ok(observedTarget.isFile() && !observedTarget.isSymbolicLink());
    assert.equal(observedTarget.dev, sourceBefore.dev);
    assert.notEqual(observedTarget.ino, sourceBefore.ino);
    const exists = expected !== 'target-only';
    if (exists) {
      const observedSource = await lstat(source, { bigint: true });
      assert.equal(observedSource.ino, sourceBefore.ino);
      assert.equal(observedSource.dev, sourceBefore.dev);
      assert.deepEqual(await readFile(source), bytes);
    } else await assert.rejects(lstat(source), { code: 'ENOENT' });
    const expectedBytes = expected === 'empty' ? Buffer.alloc(0)
      : expected === 'partial' ? bytes.subarray(0, Math.floor(bytes.length / 2)) : bytes;
    assert.deepEqual(target, expectedBytes);
    // A new exclusive open of each observed existing endpoint establishes
    // the fixture child released its retained file handles. This is fixed
    // test data, not an exposed private tool or production recovery.
    const exclusive = String.raw`
$ErrorActionPreference='Stop'
$r=[Console]::In.ReadToEnd()|ConvertFrom-Json
foreach($p in $r.paths){
 $h=[IO.File]::Open($p,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::None)
 try { if(!$h.CanRead){throw 'FIXTURE_HANDLE_UNPROVEN'} } finally {$h.Dispose()}
}
'FIXTURE_HANDLES_RELEASED'
`;
    const handles = spawnSync(POWERSHELL, ['-NoProfile','-NonInteractive','-EncodedCommand',
      Buffer.from(exclusive,'utf16le').toString('base64')],{
      input:JSON.stringify({paths:exists?[source,destination]:[destination]}),
      encoding:'utf8',windowsHide:true,timeout:10000,maxBuffer:4096,
    });
    assert.equal(handles.error,undefined);
    assert.equal(handles.status,0);
    assert.equal(handles.stdout.trim(),'FIXTURE_HANDLES_RELEASED');
    // An explicit disposable-fixture recovery rehearsal after a verified
    // target-only state uses the original, uninstrumented move route with a
    // fresh reverse request. No replay or cleanup on the uncertain operation.
    if (!exists) {
      const recovered = await move({ source: destination, destination: source,
        expectedSha256: digest(bytes), verifiedContentTransfer: true });
      assert.equal(recovered.ok, true, JSON.stringify(recovered));
      assert.deepEqual(await readFile(source), bytes);
      await assert.rejects(lstat(destination), { code: 'ENOENT' });
    }
    // Preserve these synthetic fixture endpoints after exact observations and
    // any explicit recovery. No fixture cleanup is inferred from UNKNOWN;
    // independent CI/fixture ownership can retain or retire the scratch data.
    for (const [path, prior] of [[root,rootBefore],[targetDir,dirBefore]]) {
      const now = await lstat(path,{bigint:true});
      assert.ok(now.isDirectory() && !now.isSymbolicLink());
      assert.equal(now.dev,prior.dev); assert.equal(now.ino,prior.ino);
    }
    // No auto-cleanup, even for fixture-owned names.
});
