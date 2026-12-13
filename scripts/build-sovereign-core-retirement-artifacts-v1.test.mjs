import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash, randomBytes } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, realpathSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { win32 } from 'node:path';
import { spawnSync } from 'node:child_process';
import { buildCoreRetirementCapturedBuildInvocationV1 as buildInvocation,
  buildCoreRetirementApprovalInvocationV1, prepareCoreRetirementArtifactsV1 }
  from './build-sovereign-core-retirement-artifacts-v1.mjs';
import { CORE_RETIREMENT_SOURCE_PATHS_V1 } from './sovereign-core-retirement-artifact-v1.mjs';
import {createCapturedSourceFixtureV1,renderCapturedSourceFixtureV1,projectCoreToolFixtureV1} from './fixtures/windows-source-proof-host-v1.mjs';

const staging = 'C:\\Users\\Stephan Callear\\AppData\\Local\\Temp';
const prefix = staging + '\\CoreRetirementPrepared-';
const fakeHead = 'a'.repeat(40);
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const directoryFor = nonce => prefix + fakeHead + '-' + nonce;
const requestDirectory = directoryFor('b'.repeat(32));
const buildScriptName = 'scripts/windows/build-sovereign-core-retirement-native-v1.ps1';
function pathsFor(directory, target) {
  const headers = ['Stephanos.CoreRetirement.ManifestV1'];
  if (target === 'Bootstrap') headers.push('SovereignCoreRetirementConfigV1.h', 'SovereignCoreRetirementPackageV1.h');
  return [...CORE_RETIREMENT_SOURCE_PATHS_V1.map(path => win32.join(directory, 'source', ...path.split('/'))),
    ...headers.map(path => win32.join(directory, 'headers', path))];
}
function requestFor(target = 'Guard') {
  return { directory: requestDirectory, target,
    expectedInputs: pathsFor(requestDirectory, target).map(path => ({ path, bytes: 1, sha256: 'c'.repeat(64) })) };
}

test('captured compilation refuses caller-selected roots, targets and missing invocation data', () => {
  for (const request of [undefined, {}, { ...requestFor(), directory: 'C:\\unqualified' },
    { ...requestFor(), directory: requestDirectory + '\\..\\elsewhere' },
    { ...requestFor(), directory: requestDirectory.replace(fakeHead, 'A'.repeat(40)) },
    { ...requestFor(), target: 'Fixtures' }, { ...requestFor(), target: 'CallerCommand' },
    { ...requestFor(), expectedInputs: null }]) {
    assert.throws(() => buildInvocation(request), /CORE_RETIREMENT_CAPTURED_BUILD_REQUEST_REFUSED/);
  }
});

test('every compilation phase requires its complete exact source and generated-input domain', () => {
  for (const target of ['Guard', 'Bootstrap']) {
    const request = requestFor(target);
    const script = buildInvocation(request);
    assert.ok(Buffer.from(script, 'utf16le').toString('base64').length <= 30000);
    for (let missing = 0; missing < request.expectedInputs.length; missing++) {
      assert.throws(() => buildInvocation({ ...request,
        expectedInputs: request.expectedInputs.filter((_, index) => index !== missing) }),
      /CORE_RETIREMENT_CAPTURED_BUILD_INPUT_MISSING/);
    }
    const [first] = request.expectedInputs;
    for (const expectedInputs of [[...request.expectedInputs, first],
      [{ ...first, path: win32.join(requestDirectory, 'unqualified.ps1') }, ...request.expectedInputs.slice(1)],
      [{ ...first, extraAuthority: true }, ...request.expectedInputs.slice(1)]]) {
      assert.throws(() => buildInvocation({ ...request, expectedInputs }),
        /CORE_RETIREMENT_CAPTURED_BUILD_INPUT_REFUSED/);
    }
  }
});

test('captured input hashes and byte bounds cannot be replaced by malformed metadata', () => {
  const request = requestFor();
  for (const changes of [{ sha256: 'f'.repeat(63) }, { sha256: 'F'.repeat(64) }, { sha256: null },
    { bytes: -1 }, { bytes: 1.5 }, { bytes: 134217729 }, { bytes: '1' }]) {
    assert.throws(() => buildInvocation({ ...request,
      expectedInputs: [{ ...request.expectedInputs[0], ...changes }, ...request.expectedInputs.slice(1)] }),
    /CORE_RETIREMENT_CAPTURED_BUILD_INPUT_REFUSED/);
  }
});

// This probe executes no compiler or runtime entrypoint. It proves the actual
// generated WinPS wrapper holds named source files and real ancestors before
// evaluating the staged script. Every payload is explicitly test-only.
const probe = String.raw`$ErrorActionPreference='Stop'
$source=[IO.Path]::Combine($PSScriptRoot,'SovereignOwnerObservationNativeV1.cs')
$writeDenied=$false
try{$writer=[IO.File]::Open($source,'Open','Write','ReadWrite');$writer.Dispose()}catch{$writeDenied=$true}
$renameDenied=$false
try{[IO.Directory]::Move($PSScriptRoot,$PSScriptRoot+'-redirected')}catch{$renameDenied=$true}
if(-not $writeDenied -or -not $renameDenied){throw 'CAPTURED_PIN_PROBE_FAILED'}
[Console]::Write('SOURCE_WRAPPER_PIN_PROBE_PASS')
`;

function removeOwnedFixture(directory) {
  // Check the resolved absolute target before this one bounded recursive
  // deletion. Never delete another prepared package or traverse a reparse.
  assert.match(directory.slice(prefix.length), new RegExp('^' + fakeHead + '-[a-f0-9]{32}$'));
  assert.equal(win32.dirname(directory), staging);
  assert.equal(lstatSync(directory).isSymbolicLink(), false);
  assert.equal(realpathSync(directory).toLowerCase(), win32.resolve(directory).toLowerCase());
  const pending = [directory]; let entries = 0;
  while (pending.length) {
    const parent = pending.pop();
    for (const name of readdirSync(parent, { withFileTypes: true })) {
      assert.ok(++entries <= 1024, 'Fixture cleanup inventory must remain bounded.');
      assert.equal(name.isSymbolicLink(), false);
      if (name.isDirectory()) pending.push(win32.join(parent, name.name));
    }
  }
  rmSync(directory, { recursive: true, force: false });
}

function executeFixture(t, mutate, scriptSource = probe) {
  const scope=createCapturedSourceFixtureV1('core',directoryFor(randomBytes(16).toString('hex')));
  const directory=scope.directory;t.after(()=>scope.dispose());
  const expectedInputs = [];
  for (const path of CORE_RETIREMENT_SOURCE_PATHS_V1) {
    const destination = win32.join(directory, 'source', ...path.split('/'));
    mkdirSync(win32.dirname(destination), { recursive: true });
    const bytes = Buffer.from(path === buildScriptName ? scriptSource : 'UNQUALIFIED_CAPTURED_WRAPPER_TEST_ONLY ' + path + '\n');
    writeFileSync(destination, bytes, { flag: 'wx' });
    expectedInputs.push(Object.freeze({ path: destination, bytes: bytes.length, sha256: sha256(bytes) }));
  }
  for (const part of ['headers', 'output']) mkdirSync(win32.join(directory, part));
  const manifest = win32.join(directory, 'headers', 'Stephanos.CoreRetirement.ManifestV1');
  const manifestBytes = Buffer.from('UNQUALIFIED_CAPTURED_WRAPPER_TEST_ONLY');
  writeFileSync(manifest, manifestBytes, { flag: 'wx' });
  expectedInputs.push(Object.freeze({ path: manifest, bytes: manifestBytes.length, sha256: sha256(manifestBytes) }));
  writeFileSync(win32.join(directory, 'TEST_ONLY_DO_NOT_INSTALL.json'),
    JSON.stringify({ testOnly: true, compilerInvoked: false, installed: false }), { flag: 'wx' });
  const {script,receipt}=renderCapturedSourceFixtureV1('core',directory,'Guard',expectedInputs);
  t.diagnostic(JSON.stringify(receipt));
  mutate?.(directory);
  const child = spawnSync('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
    ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
    { cwd: directory, windowsHide: true, shell: false, timeout: 15000, maxBuffer: 1048576, encoding: 'utf8',
      env: { SystemRoot: 'C:\\Windows', WINDIR: 'C:\\Windows', PATH: 'C:\\Windows\\System32' } });
  assert.equal(child.error, undefined, child.error?.message);
  assert.equal(child.signal, null);
  return child;
}
function assertRefusedBeforeEvaluation(child, blocker) {
  assert.notEqual(child.status, 0);
  const output = child.stdout + child.stderr;
  assert.match(output, blocker);
  assert.doesNotMatch(output, /SOURCE_WRAPPER_PIN_PROBE_PASS|UNSAFE_SCRIPT_EVALUATED/);
}
const windowsOnly = { skip: process.platform !== 'win32' };
test('actual WinPS wrapper retains source file and ancestor pins throughout evaluation', windowsOnly, t => {
  const child = executeFixture(t);
  assert.equal(child.status, 0, child.stderr);
  assert.equal(child.stdout, 'SOURCE_WRAPPER_PIN_PROBE_PASS');
  assert.equal(child.stderr, '');
});
test('actual WinPS wrapper refuses equal-length staged source tampering before evaluation', windowsOnly, t => {
  const child = executeFixture(t, directory => {
    const path = win32.join(directory, 'source', 'scripts', 'windows', 'SovereignOwnerObservationNativeV1.cs');
    const bytes = readFileSync(path); bytes[0] ^= 1; writeFileSync(path, bytes);
  });
  assertRefusedBeforeEvaluation(child, /CAPTURED_BUILD_HASH_MISMATCH/);
});
test('actual WinPS wrapper refuses replacement of the staged build script before evaluation', windowsOnly, t => {
  const child = executeFixture(t, directory => writeFileSync(win32.join(directory, 'source', ...buildScriptName.split('/')),
    '[Console]::Write("UNSAFE_SCRIPT_EVALUATED")'));
  assertRefusedBeforeEvaluation(child, /CAPTURED_BUILD_(?:LENGTH|HASH)_MISMATCH/);
});
test('actual WinPS wrapper refuses an absent staged input before evaluation', windowsOnly, t => {
  const child = executeFixture(t, directory => rmSync(win32.join(directory, 'source', 'scripts', 'windows',
    'SovereignOwnerObservationNativeV1.cs')));
  assertRefusedBeforeEvaluation(child, /CAPTURED_BUILD_FILE_UNPROVEN/);
});

test('Core Windows approval emission is closed, zero-argument and never executes its body', () => {
  const request = { directory: requestDirectory, expectedMain: fakeHead,
    operatorSid: 'S-1-5-21-1-2-3-1000', bootstrapSha256: 'd'.repeat(64) };
  for (const change of [{ directory: 'C:\\other' }, { directory: requestDirectory + '\\..' },
    { expectedMain: 'f'.repeat(40) }, { operatorSid: 'S-1-5-18' }, { bootstrapSha256: 'D'.repeat(64) }])
    assert.throws(() => buildCoreRetirementApprovalInvocationV1({ ...request, ...change }), /CORE_RETIREMENT_APPROVAL_PARENT_REQUEST_REFUSED/);
  const body = buildCoreRetirementApprovalInvocationV1(request);
  assert.match(body, /ShellExecuteExW/); assert.match(body, /APPROVAL_PARENT_LIMITED_OPERATOR_REQUIRED/);
  assert.match(body, /core-retirement-bootstrap\.exe/); assert.doesNotMatch(body, /observer-launcher|taskschd|Register-ScheduledTask|Add-Type/);
  assert.match(body, /retirementReadbackProven":false/); assert.match(body, /runtimeQualificationGranted":false/);
  assert.match(body, /while\(-not \$terminal\)/);
});

test('normal Core preparation refuses invalid arguments before any capture, compilation or lock access', () => {
  for (const head of [undefined, '', {}, [], 'A'.repeat(40), 'a'.repeat(39), 'a'.repeat(41)])
    assert.throws(() => prepareCoreRetirementArtifactsV1(head), /CORE_RETIREMENT_PREPARE_WINDOWS_MAIN_REQUIRED/);
});

test('optional original-source fence metadata cannot accept a grant flag, accessor or new execution option', () => {
  let reads = 0;
  const accessor = Object.defineProperty({}, 'originalSourceFence', { enumerable: true, get() { reads++; return {}; } });
  for (const options of [null, [], true, Object.create(null), { approved: true }, { execute: true },
    { originalSourceFence: true }, { originalSourceFence: [] }, accessor])
    assert.throws(() => prepareCoreRetirementArtifactsV1(fakeHead, options), /CORE_RETIREMENT_PREPARE_OPTIONS_REFUSED/);
  assert.equal(reads, 0);
  assert.throws(() => prepareCoreRetirementArtifactsV1('invalid', { originalSourceFence: null }),
    /CORE_RETIREMENT_PREPARE_WINDOWS_MAIN_REQUIRED/);
});

test('real normal compiler adapter proves both image roles in a private unqualified package without executing either image', { ...windowsOnly, timeout: 120000 }, t => {
  const scope=createCapturedSourceFixtureV1('core',directoryFor(randomBytes(16).toString('hex')));
  const directory=scope.directory;t.after(()=>scope.dispose());
  mkdirSync(win32.join(directory, 'headers')); mkdirSync(win32.join(directory, 'output'));
  const expected = new Map();
  const capture = (path, value) => {
    const bytes = Buffer.isBuffer(value) ? value : Buffer.from(value);
    mkdirSync(win32.dirname(path), { recursive: true }); writeFileSync(path, bytes, { flag: 'wx' });
    expected.set(path, { path, bytes: bytes.length, sha256: sha256(bytes) });
  };
  for (const [index, path] of CORE_RETIREMENT_SOURCE_PATHS_V1.entries()) {
    let bytes = 'UNQUALIFIED_CORE_COMPILE_FIXTURE_ONLY ' + path;
    if (path === buildScriptName || path.endsWith('/build-sovereign-owner-observer-native-v1.ps1')
      || path.endsWith('/SovereignOwnerObservationNativeSupportV1.h')) bytes = readFileSync(new URL('../' + path, import.meta.url));
    else if (path.endsWith('/SovereignCoreLockRetirementGuardV1.cs')) bytes =
      'namespace Stephanos.Sovereign.CoreRetirement { public static class SovereignCoreLockRetirementGuardEntryV1 { public static int Main(string[] a) { return 2; } } }';
    else if (path.endsWith('.cs')) bytes = 'namespace UnqualifiedCoreCompileFixture { internal sealed class Unit' + index + ' {} }';
    else if (path.endsWith('.cpp')) bytes = '#include "SovereignOwnerObservationNativeSupportV1.h"\n'
      + '#if __has_include(<stephanos-unrecorded-core-fixture.h>)\n#error UNRECORDED_GENERATED_HEADER_ENTERED\n#endif\n'
      + '#ifndef CORE_COMPILE_FIXTURE\n#error EXACT_CONFIG_NOT_FORCED\n#endif\nint wmain(int,wchar_t**) { return 2; }\n';
    if(path===buildScriptName){const projected=projectCoreToolFixtureV1('build-script',bytes);bytes=projected.bytes;t.diagnostic(JSON.stringify(projected.receipt));}
    capture(win32.join(directory, 'source', ...path.split('/')), bytes);
  }
  capture(win32.join(directory, 'headers', 'Stephanos.CoreRetirement.ManifestV1'), 'UNQUALIFIED_RESOURCE_DO_NOT_EXECUTE');
  for (const name of ['windows.h', 'stdlib.h', 'stddef.h', 'stephanos-unrecorded-core-fixture.h'])
    writeFileSync(win32.join(directory, 'headers', name), '#error UNRECORDED_GENERATED_HEADER_ENTERED\n');
  writeFileSync(win32.join(directory, 'TEST_ONLY_DO_NOT_INSTALL.json'), JSON.stringify({ testOnly: true, productionImagesExecuted: false, installed: false }));
  const run = target => {
    const {script:body,receipt:projection}=renderCapturedSourceFixtureV1('core',directory,target,[...expected.values()]);
    t.diagnostic(JSON.stringify(projection));
    const child = spawnSync('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(body, 'utf16le').toString('base64')],
      { cwd: directory, windowsHide: true, shell: false, timeout: 90000, maxBuffer: 1048576, encoding: 'utf8',
        env: { SystemRoot: 'C:\\Windows', WINDIR: 'C:\\Windows', PATH: 'C:\\Windows\\System32' } });
    assert.equal(child.error, undefined, child.error?.message); assert.equal(child.status, 0, child.stderr);
    const receipt = JSON.parse(child.stdout.trim()); assert.equal(receipt.target, target);
    for (const field of ['sourceBeforeAfterStable', 'compilerDescendantsExited', 'windowsGuiSubsystem', 'x64Image']) assert.equal(receipt[field], true);
    for (const field of ['productionImageExecuted', 'installed', 'operatorApproved', 'lockAccessed', 'lockRetired', 'runtimeQualificationGranted']) assert.equal(receipt[field], false);
    assert.equal(receipt.managedEntry, target === 'Guard');
    assert.equal(receipt.sha256, sha256(readFileSync(receipt.imagePath)));
    return receipt;
  };
  run('Guard');
  capture(win32.join(directory, 'headers', 'SovereignCoreRetirementConfigV1.h'), '#pragma once\n#define CORE_COMPILE_FIXTURE 1\n');
  capture(win32.join(directory, 'headers', 'SovereignCoreRetirementPackageV1.h'), '#pragma once\n#include "SovereignCoreRetirementConfigV1.h"\n');
  const bootstrap = run('Bootstrap');
  assert.equal(bootstrap.preEntrySystem32Imports, true); assert.equal(bootstrap.staticRuntime, true);
});
