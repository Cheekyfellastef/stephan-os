import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash, randomBytes } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { win32 } from 'node:path';
import { spawnSync } from 'node:child_process';
import { buildOwnerObserverCapturedBuildInvocationV1 as buildInvocation }
  from './build-sovereign-owner-observer-artifacts-v1.mjs';
import { OWNER_OBSERVER_SOURCE_PATHS_V1 } from './sovereign-fixed-runtime-installer-candidate-v1.mjs';
import {createCapturedSourceFixtureV1,renderCapturedSourceFixtureV1} from './fixtures/windows-source-proof-host-v1.mjs';

const staging = 'C:\\Users\\Stephan Callear\\.codex\\tmp';
const prefix = staging + '\\OwnerObserverPrepared-';
const fakeHead = 'a'.repeat(40);
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const directoryFor = nonce => prefix + fakeHead + '-' + nonce;
const requestDirectory = directoryFor('b'.repeat(32));
const buildScriptName = 'scripts/windows/build-sovereign-owner-observer-native-v1.ps1';
function pathsFor(directory, target) {
  const headers = ['Stephanos.OwnerObservation.ManifestV1'];
  if (target !== 'Observer') headers.push('SovereignOwnerObservationConfigV1.h');
  if (target === 'Installer') headers.push('SovereignOwnerObservationPackageV1.h');
  return [...OWNER_OBSERVER_SOURCE_PATHS_V1.map(path => win32.join(directory, 'source', ...path.split('/'))),
    ...headers.map(path => win32.join(directory, 'headers', path))];
}
function requestFor(target = 'Observer') {
  return { directory: requestDirectory, target,
    expectedInputs: pathsFor(requestDirectory, target).map(path => ({ path, bytes: 1, sha256: 'c'.repeat(64) })) };
}

test('captured compilation refuses caller-selected roots, targets and missing invocation data', () => {
  for (const request of [undefined, {}, { ...requestFor(), directory: 'C:\\unqualified' },
    { ...requestFor(), directory: requestDirectory + '\\..\\elsewhere' },
    { ...requestFor(), directory: requestDirectory.replace(fakeHead, 'A'.repeat(40)) },
    { ...requestFor(), target: 'Fixtures' }, { ...requestFor(), target: 'CallerCommand' },
    { ...requestFor(), expectedInputs: null }]) {
    assert.throws(() => buildInvocation(request), /OWNER_OBSERVER_CAPTURED_BUILD_REQUEST_REFUSED/);
  }
});

test('every compilation phase requires its complete exact source and generated-input domain', () => {
  for (const target of ['Observer', 'Launcher', 'Installer']) {
    const request = requestFor(target);
    const script = buildInvocation(request);
    assert.ok(Buffer.from(script, 'utf16le').toString('base64').length <= 30000);
    for (let missing = 0; missing < request.expectedInputs.length; missing++) {
      assert.throws(() => buildInvocation({ ...request,
        expectedInputs: request.expectedInputs.filter((_, index) => index !== missing) }),
      /OWNER_OBSERVER_CAPTURED_BUILD_INPUT_MISSING/);
    }
    const [first] = request.expectedInputs;
    for (const expectedInputs of [[...request.expectedInputs, first],
      [{ ...first, path: win32.join(requestDirectory, 'unqualified.ps1') }, ...request.expectedInputs.slice(1)],
      [{ ...first, extraAuthority: true }, ...request.expectedInputs.slice(1)]]) {
      assert.throws(() => buildInvocation({ ...request, expectedInputs }),
        /OWNER_OBSERVER_CAPTURED_BUILD_INPUT_REFUSED/);
    }
  }
});

test('captured input hashes and byte bounds cannot be replaced by malformed metadata', () => {
  const request = requestFor();
  for (const changes of [{ sha256: 'f'.repeat(63) }, { sha256: 'F'.repeat(64) }, { sha256: null },
    { bytes: -1 }, { bytes: 1.5 }, { bytes: 134217729 }, { bytes: '1' }]) {
    assert.throws(() => buildInvocation({ ...request,
      expectedInputs: [{ ...request.expectedInputs[0], ...changes }, ...request.expectedInputs.slice(1)] }),
    /OWNER_OBSERVER_CAPTURED_BUILD_INPUT_REFUSED/);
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
  rmSync(directory, { recursive: true, force: false });
}

function executeFixture(t, mutate, scriptSource = probe) {
  const scope=createCapturedSourceFixtureV1('observer',directoryFor(randomBytes(16).toString('hex')));
  const directory=scope.directory;t.after(()=>scope.dispose());
  const expectedInputs = [];
  for (const path of OWNER_OBSERVER_SOURCE_PATHS_V1) {
    const destination = win32.join(directory, 'source', ...path.split('/'));
    mkdirSync(win32.dirname(destination), { recursive: true });
    const bytes = Buffer.from(path === buildScriptName ? scriptSource : 'UNQUALIFIED_CAPTURED_WRAPPER_TEST_ONLY ' + path + '\n');
    writeFileSync(destination, bytes, { flag: 'wx' });
    expectedInputs.push(Object.freeze({ path: destination, bytes: bytes.length, sha256: sha256(bytes) }));
  }
  for (const part of ['headers', 'output']) mkdirSync(win32.join(directory, part));
  const manifest = win32.join(directory, 'headers', 'Stephanos.OwnerObservation.ManifestV1');
  const manifestBytes = Buffer.from('UNQUALIFIED_CAPTURED_WRAPPER_TEST_ONLY');
  writeFileSync(manifest, manifestBytes, { flag: 'wx' });
  expectedInputs.push(Object.freeze({ path: manifest, bytes: manifestBytes.length, sha256: sha256(manifestBytes) }));
  writeFileSync(win32.join(directory, 'TEST_ONLY_DO_NOT_INSTALL.json'),
    JSON.stringify({ testOnly: true, compilerInvoked: false, installed: false }), { flag: 'wx' });
  const {script,receipt}=renderCapturedSourceFixtureV1('observer',directory,'Observer',expectedInputs);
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

test('actual compiler Job retires a deliberately lingering owned child after compiler terminal', windowsOnly, t => {
  const nativeSource = readFileSync(new URL('./windows/build-sovereign-owner-observer-native-v1.ps1', import.meta.url));
  const harness = String.raw`param([string]$Target,[string]$GeneratedHeaderDirectory,[string]$OutputDirectory)
$ErrorActionPreference='Stop'
$source=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('__SOURCE__'))
$tokens=$null;$errors=$null
$ast=[Management.Automation.Language.Parser]::ParseInput($source,[ref]$tokens,[ref]$errors)
if($errors.Count){throw 'COMPILER_JOB_SOURCE_PARSE_FAILED'}
foreach($selected in @('New-OwnerCompilerNativeApiV1','Quote-Argument','Invoke-OwnerCompilerInJobV1')){
 $nodes=@($ast.FindAll({param($node) $node -is [Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -ceq $selected},$true))
 if($nodes.Count -ne 1){throw 'COMPILER_JOB_EXACT_SOURCE_FUNCTION_REQUIRED'}
 . ([scriptblock]::Create($nodes[0].Extent.Text))
}
$jobApi=New-OwnerCompilerNativeApiV1
$buildJob=$jobApi::CreateJobObjectW([IntPtr]::Zero,$null)
if($buildJob -eq [IntPtr]::Zero){throw 'COMPILER_JOB_FIXTURE_OUTER_JOB_FAILED'}
$script:CompilerFixtureRetainedJobV1=$buildJob
$limits=[Runtime.InteropServices.Marshal]::AllocHGlobal(144)
try{
 for($offset=0;$offset -lt 144;$offset+=8){[Runtime.InteropServices.Marshal]::WriteInt64($limits,$offset,0)}
 [Runtime.InteropServices.Marshal]::WriteInt32($limits,16,0x2000)
 if(-not $jobApi::SetInformationJobObject($buildJob,9,$limits,144) -or -not $jobApi::AssignProcessToJobObject($buildJob,$jobApi::GetCurrentProcess())){throw 'COMPILER_JOB_FIXTURE_OUTER_ASSIGNMENT_FAILED'}
}finally{[Runtime.InteropServices.Marshal]::FreeHGlobal($limits)}
$compiler='C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe'
$sdkBin='C:\Windows\System32';$output=$OutputDirectory
$marker=[IO.Path]::Combine($output,'deliberately-lingering-child.txt')
$sleeping='[IO.File]::WriteAllText('''+$marker.Replace('''','''''')+''',''STARTED'');[Threading.Thread]::Sleep(60000)'
$sleepingEncoded=[Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($sleeping))
$fake= @'
$ErrorActionPreference='Stop'
if([Environment]::GetEnvironmentVariable('STEPHANOS_COMPILER_PARENT_CANARY') -or [Environment]::GetEnvironmentVariable('CL')){throw 'COMPILER_JOB_INHERITED_ENVIRONMENT'}
$start=[Diagnostics.ProcessStartInfo]::new('C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe','-NoLogo -NoProfile -NonInteractive -EncodedCommand __SLEEP__')
$start.UseShellExecute=$false;$start.CreateNoWindow=$true
$child=[Diagnostics.Process]::Start($start)
try{
 $clock=[Diagnostics.Stopwatch]::StartNew()
 while(-not [IO.File]::Exists('__MARKER__') -and $clock.ElapsedMilliseconds -lt 3000){[Threading.Thread]::Sleep(10)}
 if(-not [IO.File]::Exists('__MARKER__') -or $child.HasExited){throw 'COMPILER_JOB_LINGERING_CHILD_NOT_STARTED'}
 [Console]::Write('{"childId":'+$child.Id+',"childBirth":"'+$child.StartTime.ToUniversalTime().ToFileTimeUtc()+'","aliveAtCompilerExit":true}')
}finally{$child.Dispose()}
exit 0
'@
$fake=$fake.Replace('__SLEEP__',$sleepingEncoded).Replace('__MARKER__',$marker.Replace('''',''''''))
$arguments=@('-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',[Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($fake)))
[Environment]::SetEnvironmentVariable('STEPHANOS_COMPILER_PARENT_CANARY','UNTRUSTED_PARENT_ONLY')
[Environment]::SetEnvironmentVariable('CL','UNTRUSTED_PARENT_ONLY')
$script:OwnerObserverCompilerCustodyUnresolvedV1=$false
$clock=[Diagnostics.Stopwatch]::StartNew();$result=Invoke-OwnerCompilerInJobV1
if($result.ExitCode -ne 0 -or -not $result.DescendantsExited -or $script:OwnerObserverCompilerCustodyUnresolvedV1 -or $clock.ElapsedMilliseconds -ge 15000){throw 'COMPILER_JOB_CLEANUP_NOT_PROVEN'}
$observed=$result.StandardOutput|ConvertFrom-Json
if(-not $observed.aliveAtCompilerExit -or -not [IO.File]::Exists($marker)){throw 'COMPILER_JOB_MISSING_LINGERING_CHILD_PROOF'}
$remaining=$null
try{
 try{$remaining=[Diagnostics.Process]::GetProcessById([int]$observed.childId)}catch [ArgumentException]{}
 if($null -ne $remaining -and $remaining.StartTime.ToUniversalTime().ToFileTimeUtc().ToString() -ceq $observed.childBirth -and -not $remaining.HasExited){throw 'COMPILER_JOB_LINGERING_CHILD_SURVIVED'}
}finally{if($null -ne $remaining){$remaining.Dispose()}}
$accounting=[Runtime.InteropServices.Marshal]::AllocHGlobal(48)
try{
 [uint32]$returned=0
 if(-not $jobApi::QueryInformationJobObject($buildJob,1,$accounting,48,[ref]$returned) -or $returned -ne 48 -or [Runtime.InteropServices.Marshal]::ReadInt32($accounting,40) -ne 1){throw 'COMPILER_JOB_OUTER_NOT_SELF_ONLY'}
}finally{[Runtime.InteropServices.Marshal]::FreeHGlobal($accounting)}
[Console]::Write('COMPILER_OWNED_SUBTREE_CLEANUP_PASS')
`.replace('__SOURCE__', nativeSource.toString('base64'));
  const child = executeFixture(t, undefined, harness);
  assert.equal(child.status, 0, child.stderr);
  assert.equal(child.stdout, 'COMPILER_OWNED_SUBTREE_CLEANUP_PASS');
});

test('actual native fixture excludes unrecorded generated system and optional headers', windowsOnly, t => {
  const scope=createCapturedSourceFixtureV1('observer',directoryFor(randomBytes(16).toString('hex')));
  const directory=scope.directory;t.after(()=>scope.dispose());
  const sourceDirectory = win32.join(directory, 'source', 'scripts', 'windows');
  mkdirSync(win32.join(sourceDirectory, 'fixtures'), { recursive: true });
  const headers = win32.join(directory, 'headers'); mkdirSync(headers);
  for (const name of ['windows.h', 'stdlib.h', 'stddef.h', 'stephanos-unrecorded-optional.h']) {
    writeFileSync(win32.join(headers, name), '#error UNRECORDED_GENERATED_HEADER_ENTERED_COMPILATION\n', { flag: 'wx' });
  }
  for (const name of ['build-sovereign-owner-observer-native-v1.ps1', 'SovereignOwnerObservationNativeSupportV1.h',
    'fixtures/OwnerObservationNativeLauncherFixturesV1.cpp']) {
    let bytes = readFileSync(new URL('./windows/' + name, import.meta.url));
    if (name.endsWith('.cpp')) bytes = Buffer.concat([Buffer.from('#if __has_include(<stephanos-unrecorded-optional.h>)\n#error UNRECORDED_OPTIONAL_HEADER_ENTERED_COMPILATION\n#endif\n'), bytes]);
    writeFileSync(win32.join(sourceDirectory, ...name.split('/')), bytes, { flag: 'wx' });
  }
  writeFileSync(win32.join(directory, 'TEST_ONLY_DO_NOT_INSTALL.json'), JSON.stringify({ testOnly: true, installed: false }));
  const child = spawnSync('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
    ['-NoLogo', '-NoProfile', '-NonInteractive', '-File', win32.join(sourceDirectory, 'build-sovereign-owner-observer-native-v1.ps1'),
      '-Target', 'Fixtures', '-GeneratedHeaderDirectory', headers, '-OutputDirectory', win32.join(directory, 'output')],
    { cwd: directory, windowsHide: true, shell: false, timeout: 90000, maxBuffer: 1048576, encoding: 'utf8',
      env: { SystemRoot: 'C:\\Windows', WINDIR: 'C:\\Windows', PATH: 'C:\\Windows\\System32' } });
  assert.equal(child.error, undefined, child.error?.message);
  assert.equal(child.status, 0, child.stderr);
  const receipt = JSON.parse(child.stdout.trim());
  assert.equal(receipt.target, 'Fixtures');
  for (const key of ['sourceBeforeAfterStable', 'compilerDescendantsExited', 'fixtureExecuted', 'fixturePassed']) assert.equal(receipt[key], true);
  for (const key of ['installed', 'operatorApproved', 'runtimeQualificationGranted']) assert.equal(receipt[key], false);
});
