// Private preparation only: compile under the existing limited Windows owner.
// This entry never elevates, accesses a live lock, installs, or mutates runtime.
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, lstatSync } from 'node:fs';
import { dirname, join, resolve, win32 } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { CORE_RETIREMENT_SOURCE_PATHS_V1, buildCoreRetirementSourceManifestV1,
  buildCoreRetirementPackageV1, buildCoreRetirementArtifactV1 } from './sovereign-core-retirement-artifact-v1.mjs';
import { renderOwnerObservationClientPowerShellV1 } from '../shared/agents/sovereignOwnerObservationClientBootstrapV1.mjs';

const ROOT = 'C:\\Users\\Stephan Callear\\Documents\\GitHub\\stephan-os';
const STAGING = 'C:\\Users\\Stephan Callear\\AppData\\Local\\Temp';
const GIT = 'C:\\Program Files\\Git\\cmd\\git.exe';
const PS = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
const sha = value => createHash('sha256').update(value).digest('hex');
const utf8 = new TextDecoder('utf-8', { fatal: true });
const literal = value => "'" + value.replaceAll("'", "''") + "'";
function fail(code) { throw Object.assign(new Error(code), { code }); }
function environment(temporary) {
  return { SystemRoot: 'C:\\Windows', windir: 'C:\\Windows',
    PATH: 'C:\\Windows\\System32', TEMP: temporary, TMP: temporary,
    USERPROFILE: 'C:\\Users\\Stephan Callear',
    PSModulePath: 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\Modules',
    DOTNET_CLI_TELEMETRY_OPTOUT: '1', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: 'NUL',
    GIT_TERMINAL_PROMPT: '0', GIT_NO_REPLACE_OBJECTS: '1', GIT_NO_LAZY_FETCH: '1', GIT_OPTIONAL_LOCKS: '0' };
}
function run(executable, args, options = {}) {
  const result = spawnSync(executable, args, { shell: false, windowsHide: true,
    cwd: ROOT, env: environment(options.temporary || STAGING), timeout: 90000,
    maxBuffer: 8 * 1024 * 1024, ...options });
  if (result.error || result.status !== 0 || result.signal) fail('CORE_RETIREMENT_PREPARE_CHILD_FAILED');
  return result;
}
function git(...args) { return run(GIT, ['--no-replace-objects', ...args]).stdout; }
function textGit(...args) { return utf8.decode(git(...args)).trim(); }
function windows(script, temporary) {
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  if (encoded.length > 30000) fail('CORE_RETIREMENT_PREPARE_COMMAND_BOUND');
  return utf8.decode(run(PS, ['-NoLogo', '-NoProfile', '-NonInteractive',
    '-EncodedCommand', encoded], { temporary }).stdout).trim();
}
function physicalDirectory(path) {
  const full = resolve(path);
  if (!/^[A-Za-z]:\\/.test(full)) fail('CORE_RETIREMENT_PREPARE_PATH_REFUSED');
  for (let current = full; ; current = dirname(current)) {
    const info = lstatSync(current);
    if (!info.isDirectory() || info.isSymbolicLink()) fail('CORE_RETIREMENT_PREPARE_PARENT_REFUSED');
    const parent = dirname(current); if (parent === current) break;
  }
}
function create(path) {
  physicalDirectory(dirname(path)); mkdirSync(path); physicalDirectory(path);
}
function exclusive(path, bytes) { writeFileSync(path, bytes, { flag: 'wx' }); }
function capturedSources(expectedMain) {
  if (textGit('rev-parse', 'HEAD') !== expectedMain || textGit('branch', '--show-current') !== 'main'
    || textGit('rev-parse', 'refs/remotes/origin/main') !== expectedMain) fail('CORE_RETIREMENT_PREPARE_MAIN_MISMATCH');
  return CORE_RETIREMENT_SOURCE_PATHS_V1.map(path => {
    const bytes = git('show', expectedMain + ':' + path);
    const blobSha = createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex');
    if (utf8.decode(git('ls-tree', '-z', expectedMain, '--', path)) !== '100644 blob ' + blobSha + '\t' + path + '\0')
      fail('CORE_RETIREMENT_PREPARE_SOURCE_MEMBERSHIP_UNPROVEN');
    const actualPath = join(ROOT, ...path.split('/'));
    physicalDirectory(dirname(actualPath));
    const info = lstatSync(actualPath);
    if (!info.isFile() || info.isSymbolicLink() || info.size > 2097152) fail('CORE_RETIREMENT_PREPARE_SOURCE_REFUSED');
    const materialized = readFileSync(actualPath);
    if (utf8.decode(materialized).replaceAll('\r\n', '\n') !== utf8.decode(bytes).replaceAll('\r\n', '\n'))
      fail('CORE_RETIREMENT_PREPARE_SOURCE_DIRTY');
    return { path, contentBase64: bytes.toString('base64'),
      blobSha,
      materializedSha256: sha(materialized) };
  });
}
function sameCapture(records, expectedMain) {
  const current = capturedSources(expectedMain);
  if (JSON.stringify(current) !== JSON.stringify(records)) fail('CORE_RETIREMENT_PREPARE_SOURCE_MOVED');
}
function currentSourceProof(expectedMain, sourceTree, records) {
  const objectHash = (kind, bytes) => createHash('sha1').update(kind + ' ' + bytes.length + '\0').update(bytes).digest('hex');
  const commit = git('cat-file', 'commit', expectedMain);
  if (commit.length > 65536 || objectHash('commit', commit) !== expectedMain) fail('CORE_RETIREMENT_CURRENT_COMMIT_UNPROVEN');
  const headers = utf8.decode(commit).split('\n\n')[0].split('\n');
  if (headers.filter(line => line.startsWith('tree ')).length !== 1 || headers[0] !== 'tree ' + sourceTree)
    fail('CORE_RETIREMENT_CURRENT_TREE_UNPROVEN');
  const trees = new Map(); let total = 0, entries = 0;
  function tree(id) {
    if (trees.has(id)) return trees.get(id).leaves;
    if (trees.size >= 128) fail('CORE_RETIREMENT_CURRENT_TREE_BOUND');
    const bytes = git('cat-file', 'tree', id); total += bytes.length;
    if (total > 2097152 || objectHash('tree', bytes) !== id) fail('CORE_RETIREMENT_CURRENT_TREE_UNPROVEN');
    const leaves = new Map();
    for (let offset = 0; offset < bytes.length;) {
      const space = bytes.indexOf(32, offset), zero = bytes.indexOf(0, space + 1);
      if (space <= offset || zero <= space + 1 || zero + 21 > bytes.length || ++entries > 8192)
        fail('CORE_RETIREMENT_CURRENT_TREE_SHAPE');
      const mode = bytes.subarray(offset, space).toString('ascii');
      const name = utf8.decode(bytes.subarray(space + 1, zero));
      if (leaves.has(name)) fail('CORE_RETIREMENT_CURRENT_TREE_SHAPE');
      leaves.set(name, { mode, sha: bytes.subarray(zero + 1, zero + 21).toString('hex') }); offset = zero + 21;
    }
    trees.set(id, { bytes, leaves }); return leaves;
  }
  for (const record of records) {
    const parts = record.path.split('/'); let id = sourceTree;
    for (let index = 0; index < parts.length; index++) {
      const leaf = tree(id).get(parts[index]);
      if (!leaf || (index < parts.length - 1 ? leaf.mode !== '40000' : leaf.mode !== '100644' || leaf.sha !== record.blobSha))
        fail('CORE_RETIREMENT_CURRENT_MEMBER_UNPROVEN');
      id = leaf.sha;
    }
  }
  const proof = 'STEPHANOS_FIXED_RUNTIME_SOURCE_V1 ' + expectedMain + ' ' + commit.toString('base64') + ' '
    + [...trees].sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0).map(([id, row]) => id + ':' + row.bytes.toString('base64')).join(' ');
  if (Buffer.byteLength(proof) > 3145728) fail('CORE_RETIREMENT_CURRENT_PROOF_BOUND');
  return proof;
}
function capturedPinPrimitiveV1() {
  const canonical = renderOwnerObservationClientPowerShellV1();
  const marker = 'function script:New-SovereignOwnerObservationPinApiV1';
  const start = canonical.indexOf(marker), end = canonical.indexOf('\nfunction script:', start + marker.length);
  if (start < 0 || end <= start || canonical.lastIndexOf(marker) !== start) fail('CORE_RETIREMENT_CAPTURED_PIN_PRIMITIVE_UNPROVEN');
  return canonical.slice(start, end);
}

// A fixed normal-token parent for the separately qualified native bootstrap.
// Generating this body grants no review, installation or runtime authority.
// Its caller must bind current canonical source/approval evidence before use.
export function buildCoreRetirementApprovalInvocationV1({ directory, expectedMain, operatorSid, bootstrapSha256 } = {}) {
  const prefix = STAGING + '\\CoreRetirementPrepared-';
  if (typeof directory !== 'string' || !directory.startsWith(prefix)
    || !/^[a-f0-9]{40}-[a-f0-9]{32}$/.test(directory.slice(prefix.length))
    || typeof expectedMain !== 'string' || !/^[a-f0-9]{40}$/.test(expectedMain) || directory.slice(prefix.length, prefix.length + 40) !== expectedMain
    || typeof operatorSid !== 'string' || !/^S-1-5-21-[0-9]+-[0-9]+-[0-9]+-[0-9]+$/.test(operatorSid)
    || typeof bootstrapSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(bootstrapSha256)) fail('CORE_RETIREMENT_APPROVAL_PARENT_REQUEST_REFUSED');
  const image = win32.join(directory, 'core-retirement-bootstrap.exe');
  const script = String.raw`$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$PSModuleAutoLoadingPreference='None'
__PRIMITIVE__
$identity=[Security.Principal.WindowsIdentity]::GetCurrent()
try{
 if($identity.User.Value -cne '__SID__' -or $identity.ImpersonationLevel -ne [Security.Principal.TokenImpersonationLevel]::None -or
  ([Security.Principal.WindowsPrincipal]::new($identity)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)){throw 'APPROVAL_PARENT_LIMITED_OPERATOR_REQUIRED'}
}finally{$identity.Dispose()}
$native=New-SovereignOwnerObservationPinApiV1
$pins=[Collections.Generic.List[IDisposable]]::new();$script:CoreRetirementApprovalPinsV1=$pins
$parents=[Collections.Generic.Stack[string]]::new()
$image=__IMAGE__
for($parent=[IO.Path]::GetDirectoryName($image);$parent;$parent=[IO.Path]::GetDirectoryName($parent)){$parents.Push($parent)}
while($parents.Count){
 $raw=$native::CreateFileW($parents.Pop(),2147483648,3,[IntPtr]::Zero,3,0x02200000,[IntPtr]::Zero)
 $pin=[Microsoft.Win32.SafeHandles.SafeFileHandle]::new($raw,$true);$pins.Add($pin)
 $info=[Runtime.InteropServices.Marshal]::AllocHGlobal(52)
 try{if($pin.IsInvalid -or -not $native::GetFileInformationByHandle($pin,$info) -or
  ([Runtime.InteropServices.Marshal]::ReadInt32($info)-band 0x410)-ne 0x10){throw 'APPROVAL_PARENT_NAMESPACE_UNPROVEN'}}
 finally{[Runtime.InteropServices.Marshal]::FreeHGlobal($info)}
}
# No FILE_SHARE_WRITE: Windows also refuses prior file mappings with write
# access. Image-section creation is deliberately not used as that exclusion.
$raw=$native::CreateFileW($image,2147483648,1,[IntPtr]::Zero,3,0x00200000,[IntPtr]::Zero)
$entry=[Microsoft.Win32.SafeHandles.SafeFileHandle]::new($raw,$true);$pins.Add($entry)
$info=[Runtime.InteropServices.Marshal]::AllocHGlobal(52)
try{
 if($entry.IsInvalid -or -not $native::GetFileInformationByHandle($entry,$info) -or
  ([Runtime.InteropServices.Marshal]::ReadInt32($info)-band 0x410)-ne 0 -or [Runtime.InteropServices.Marshal]::ReadInt32($info,40)-ne 1){throw 'APPROVAL_PARENT_ENTRY_UNPROVEN'}
 $entryIdentity=([Runtime.InteropServices.Marshal]::ReadInt32($info,28)).ToString()+':'+
  ([Runtime.InteropServices.Marshal]::ReadInt32($info,44)).ToString()+':'+([Runtime.InteropServices.Marshal]::ReadInt32($info,48)).ToString()
}
finally{[Runtime.InteropServices.Marshal]::FreeHGlobal($info)}
$stream=[IO.FileStream]::new($entry,[IO.FileAccess]::Read);$pins.Add($stream)
function Test-ApprovalParentDigestV1{
 $info=[Runtime.InteropServices.Marshal]::AllocHGlobal(52)
 try{
  if(-not $native::GetFileInformationByHandle($entry,$info) -or
   ([Runtime.InteropServices.Marshal]::ReadInt32($info)-band 0x410)-ne 0 -or [Runtime.InteropServices.Marshal]::ReadInt32($info,40)-ne 1){throw 'APPROVAL_PARENT_ENTRY_CHANGED'}
  $currentIdentity=([Runtime.InteropServices.Marshal]::ReadInt32($info,28)).ToString()+':'+
   ([Runtime.InteropServices.Marshal]::ReadInt32($info,44)).ToString()+':'+([Runtime.InteropServices.Marshal]::ReadInt32($info,48)).ToString()
  if($currentIdentity -cne $entryIdentity){throw 'APPROVAL_PARENT_ENTRY_IDENTITY_CHANGED'}
 }
 finally{[Runtime.InteropServices.Marshal]::FreeHGlobal($info)}
 if($stream.Length -lt 512 -or $stream.Length -gt 8388608){throw 'APPROVAL_PARENT_IMAGE_BOUND'}
 $stream.Position=0;$sha=[Security.Cryptography.SHA256]::Create()
 try{$actual=([BitConverter]::ToString($sha.ComputeHash($stream))).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()}
 if($actual -cne '__SHA__'){throw 'APPROVAL_PARENT_IMAGE_CHANGED'}
}
Test-ApprovalParentDigestV1
$name=[Reflection.AssemblyName]::new('Stephanos.CoreRetirementApprovalParentV1')
$assembly=[AppDomain]::CurrentDomain.DefineDynamicAssembly($name,[Reflection.Emit.AssemblyBuilderAccess]::Run)
$builder=$assembly.DefineDynamicModule('Native').DefineType('Stephanos.CoreRetirementApprovalParentV1',[Reflection.TypeAttributes]'Public,Abstract,Sealed')
foreach($row in @(
 @('ShellExecuteExW','shell32.dll',[bool],[type[]]@([IntPtr])),
 @('WaitForSingleObject','kernel32.dll',[uint32],[type[]]@([IntPtr],[uint32])),
 @('GetExitCodeProcess','kernel32.dll',[bool],[type[]]@([IntPtr],[uint32].MakeByRefType())),
 @('QueryFullProcessImageNameW','kernel32.dll',[bool],[type[]]@([IntPtr],[uint32],[Text.StringBuilder],[uint32].MakeByRefType())),
 @('CloseHandle','kernel32.dll',[bool],[type[]]@([IntPtr]))
)){
 $method=$builder.DefinePInvokeMethod($row[0],('C:\Windows\System32\'+$row[1]),$row[0],[Reflection.MethodAttributes]'Public,Static,PinvokeImpl',
  [Reflection.CallingConventions]::Standard,$row[2],$row[3],[Runtime.InteropServices.CallingConvention]::Winapi,[Runtime.InteropServices.CharSet]::Unicode)
 $method.SetImplementationFlags([Reflection.MethodImplAttributes]::PreserveSig)
}
$shell=$builder.CreateType();$request=[Runtime.InteropServices.Marshal]::AllocHGlobal(112)
$strings=[Collections.Generic.List[IntPtr]]::new();$process=[IntPtr]::Zero;$terminal=$false
try{
 for($i=0;$i -lt 112;$i+=8){[Runtime.InteropServices.Marshal]::WriteInt64($request,$i,0)}
 [Runtime.InteropServices.Marshal]::WriteInt32($request,0,112)
 [Runtime.InteropServices.Marshal]::WriteInt32($request,4,0x140)
 foreach($row in @(@(16,'runas'),@(24,$image),@(40,'C:\Windows\System32'))){
  $value=[Runtime.InteropServices.Marshal]::StringToHGlobalUni($row[1]);$strings.Add($value);[Runtime.InteropServices.Marshal]::WriteIntPtr($request,$row[0],$value)
 }
 # Native zero-argument GUI bootstrap. Its fixed SELF watchdog owns its bound;
 # this parent never kills a foreign PID or releases pins while it is live.
 if(-not $shell::ShellExecuteExW($request)){throw 'APPROVAL_PARENT_WINDOWS_APPROVAL_OR_LAUNCH_REFUSED'}
 $process=[Runtime.InteropServices.Marshal]::ReadIntPtr($request,104)
 if($process -eq [IntPtr]::Zero){throw 'APPROVAL_PARENT_CHILD_HANDLE_UNPROVEN'}
 [uint32]$length=32768;$path=[Text.StringBuilder]::new(32768)
 if(-not $shell::QueryFullProcessImageNameW($process,0,$path,[ref]$length) -or
  -not [string]::Equals($path.ToString(),$image,[StringComparison]::OrdinalIgnoreCase)){throw 'APPROVAL_PARENT_CHILD_IMAGE_UNPROVEN'}
 while($true){$wait=$shell::WaitForSingleObject($process,1000);if($wait -eq 0){$terminal=$true;break};if($wait -ne 258){throw 'APPROVAL_PARENT_CHILD_WAIT_UNPROVEN'}}
 [uint32]$exit=259;if(-not $shell::GetExitCodeProcess($process,[ref]$exit) -or $exit -ne 0){throw 'APPROVAL_PARENT_INSTALLER_TERMINAL_FAILED'}
 Test-ApprovalParentDigestV1
 [Console]::WriteLine('CORE_RETIREMENT_BOOTSTRAP_EXIT_V1={"sourceHead":"__HEAD__","bootstrapSha256":"__SHA__","exitCode":0,"retirementReadbackProven":false,"runtimeQualificationGranted":false,"custodyReleased":false}')
}finally{
 # Even a refused identity/readback does not unpin an already launched image.
 if($process -ne [IntPtr]::Zero){
  while(-not $terminal){$wait=$shell::WaitForSingleObject($process,1000);if($wait -eq 0){$terminal=$true}else{[Threading.Thread]::Sleep(25)}}
  [void]$shell::CloseHandle($process)
 }
 foreach($value in $strings){[Runtime.InteropServices.Marshal]::FreeHGlobal($value)}
 [Runtime.InteropServices.Marshal]::FreeHGlobal($request)
}
`.replace('__PRIMITIVE__', capturedPinPrimitiveV1()).replace('__IMAGE__', literal(image))
    .replaceAll('__SID__', operatorSid).replaceAll('__SHA__', bootstrapSha256).replaceAll('__HEAD__', expectedMain);
  if (Buffer.from(script, 'utf16le').toString('base64').length > 30000) fail('CORE_RETIREMENT_APPROVAL_PARENT_COMMAND_BOUND');
  return script;
}

export function buildCoreRetirementCapturedBuildInvocationV1({ directory, target, expectedInputs } = {}) {
  const prefix = STAGING + '\\CoreRetirementPrepared-';
  if (typeof directory !== 'string' || !directory.startsWith(prefix)
    || !/^[a-f0-9]{40}-[a-f0-9]{32}$/.test(directory.slice(prefix.length))
    || !['Guard', 'Bootstrap'].includes(target) || !Array.isArray(expectedInputs))
    fail('CORE_RETIREMENT_CAPTURED_BUILD_REQUEST_REFUSED');
  const sourcePaths = CORE_RETIREMENT_SOURCE_PATHS_V1.map(path => win32.join(directory, 'source', ...path.split('/')));
  const headers = [win32.join(directory, 'headers', 'Stephanos.CoreRetirement.ManifestV1')];
  if (target === 'Bootstrap') headers.push(win32.join(directory, 'headers', 'SovereignCoreRetirementConfigV1.h'),
    win32.join(directory, 'headers', 'SovereignCoreRetirementPackageV1.h'));
  const required = [...sourcePaths, ...headers];
  const seen = new Set();
  for (const row of expectedInputs) {
    if (!row || Object.keys(row).sort().join('|') !== 'bytes|path|sha256' || !required.includes(row.path)
      || seen.has(row.path) || !/^[a-f0-9]{64}$/.test(row.sha256 || '') || !Number.isSafeInteger(row.bytes)
      || row.bytes < 0 || row.bytes > 134217728) fail('CORE_RETIREMENT_CAPTURED_BUILD_INPUT_REFUSED');
    seen.add(row.path);
  }
  if (seen.size !== required.length) fail('CORE_RETIREMENT_CAPTURED_BUILD_INPUT_MISSING');
  const rows = expectedInputs.map(row => '@(' + literal(row.path) + ',' + literal(row.sha256) + ',[long]' + row.bytes + ')').join(',\n');
  const script = String.raw`$ErrorActionPreference='Stop'
__PRIMITIVE__
$capturePins=[Collections.Generic.List[IDisposable]]::new()
$captureStreams=[Collections.Generic.List[object]]::new()
$script:CoreRetirementCapturedBuildPinsV1=$capturePins
$captureDirectories=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
$captureNative=New-SovereignOwnerObservationPinApiV1
function Pin-CapturedBuildParentV1([string]$file){
 $parents=[Collections.Generic.Stack[string]]::new()
 for($parent=[IO.Path]::GetDirectoryName($file);$parent;$parent=[IO.Path]::GetDirectoryName($parent)){$parents.Push($parent)}
 while($parents.Count){
  $parent=$parents.Pop();if(-not $captureDirectories.Add($parent)){continue}
  $raw=$captureNative::CreateFileW($parent,2147483648,3,[IntPtr]::Zero,3,0x02200000,[IntPtr]::Zero)
  $pin=[Microsoft.Win32.SafeHandles.SafeFileHandle]::new($raw,$true);$capturePins.Add($pin)
  $info=[Runtime.InteropServices.Marshal]::AllocHGlobal(52)
  try{if($pin.IsInvalid -or -not $captureNative::GetFileInformationByHandle($pin,$info) -or
   ([Runtime.InteropServices.Marshal]::ReadInt32($info)-band 0x410)-ne 0x10){throw 'CAPTURED_BUILD_PARENT_UNPROVEN'}}
  finally{[Runtime.InteropServices.Marshal]::FreeHGlobal($info)}
 }
}
function Check-CapturedBuildBytesV1($record){
 if($record.Stream.Length -ne $record.Bytes){throw 'CAPTURED_BUILD_LENGTH_MISMATCH'}
 $record.Stream.Position=0;$sha=[Security.Cryptography.SHA256]::Create()
 try{$actual=([BitConverter]::ToString($sha.ComputeHash($record.Stream))).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()}
 if($actual -cne $record.Sha256){throw 'CAPTURED_BUILD_HASH_MISMATCH'}
}
$captureRows=@(__ROWS__)
foreach($row in $captureRows){
 Pin-CapturedBuildParentV1 $row[0]
 $raw=$captureNative::CreateFileW($row[0],2147483648,1,[IntPtr]::Zero,3,0x00200000,[IntPtr]::Zero)
 $pin=[Microsoft.Win32.SafeHandles.SafeFileHandle]::new($raw,$true);$capturePins.Add($pin)
 $info=[Runtime.InteropServices.Marshal]::AllocHGlobal(52)
 try{
  if($pin.IsInvalid -or -not $captureNative::GetFileInformationByHandle($pin,$info) -or
   ([Runtime.InteropServices.Marshal]::ReadInt32($info)-band 0x410)-ne 0 -or [Runtime.InteropServices.Marshal]::ReadInt32($info,40)-ne 1){throw 'CAPTURED_BUILD_FILE_UNPROVEN'}
 }finally{[Runtime.InteropServices.Marshal]::FreeHGlobal($info)}
 $stream=[IO.FileStream]::new($pin,[IO.FileAccess]::Read);$capturePins.Add($stream)
 $record=[pscustomobject]@{Stream=$stream;Sha256=$row[1];Bytes=$row[2]};Check-CapturedBuildBytesV1 $record;$captureStreams.Add($record)
}
Pin-CapturedBuildParentV1 ([IO.Path]::Combine(__OUTPUT__,'placeholder'))
& __SCRIPT__ -Target '__TARGET__' -GeneratedHeaderDirectory __HEADERS__ -OutputDirectory __OUTPUT__
if(-not $?){throw 'NATIVE_BUILD_FAILED'}
foreach($record in $captureStreams){Check-CapturedBuildBytesV1 $record}
# Pins intentionally survive any failing invocation until this dedicated process
# exits. Its owned compiler Job cannot escape while failed output stays unproven.
`.replace('__PRIMITIVE__', capturedPinPrimitiveV1()).replace('__ROWS__', rows)
    .replaceAll('__OUTPUT__', literal(target === 'Guard' ? win32.join(directory, 'output') : directory))
    .replace('__SCRIPT__', literal(win32.join(directory, 'source', 'scripts', 'windows', 'build-sovereign-core-retirement-native-v1.ps1')))
    .replace('__HEADERS__', literal(win32.join(directory, 'headers'))).replace('__TARGET__', target);
  if (Buffer.from(script, 'utf16le').toString('base64').length > 30000) fail('CORE_RETIREMENT_CAPTURED_BUILD_COMMAND_BOUND');
  return script;
}

export function prepareCoreRetirementArtifactsV1(expectedMain, options = {}) {
  if (!options || typeof options !== 'object' || Object.getPrototypeOf(options) !== Object.prototype)
    fail('CORE_RETIREMENT_PREPARE_OPTIONS_REFUSED');
  const descriptors = Object.getOwnPropertyDescriptors(options);
  if (Reflect.ownKeys(descriptors).some(key => key !== 'originalSourceFence'
    || !Object.hasOwn(descriptors[key], 'value'))) fail('CORE_RETIREMENT_PREPARE_OPTIONS_REFUSED');
  const originalSourceFence = descriptors.originalSourceFence?.value ?? null;
  if (originalSourceFence !== null && (typeof originalSourceFence !== 'object'
    || Object.getPrototypeOf(originalSourceFence) !== Object.prototype)) fail('CORE_RETIREMENT_PREPARE_OPTIONS_REFUSED');
  if (process.platform !== 'win32' || typeof expectedMain !== 'string' || !/^[a-f0-9]{40}$/.test(expectedMain))
    fail('CORE_RETIREMENT_PREPARE_WINDOWS_MAIN_REQUIRED');
  physicalDirectory(ROOT); physicalDirectory(STAGING);
  // Kernel identity and elevation come from this actual fixed, clean child.
  const identity = JSON.parse(windows(String.raw`$ErrorActionPreference='Stop'
$identity=[Security.Principal.WindowsIdentity]::GetCurrent()
try {
 if($identity.ImpersonationLevel -ne [Security.Principal.TokenImpersonationLevel]::None){throw 'PREPARE_IMPERSONATION_REFUSED'}
 $admin=([Security.Principal.WindowsPrincipal]::new($identity)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
 if($admin){throw 'PREPARE_REQUIRES_LIMITED_OPERATOR'}
 [Console]::Write('{"sid":"'+$identity.User.Value+'","limited":true}')
} finally {$identity.Dispose()}`, STAGING));
  if (identity.limited !== true || !/^S-1-5-21-[0-9]+-[0-9]+-[0-9]+-[0-9]+$/.test(identity.sid))
    fail('CORE_RETIREMENT_PREPARE_OPERATOR_UNPROVEN');
  const sourceTree = textGit('rev-parse', expectedMain + '^{tree}');
  if (!/^[a-f0-9]{40}$/.test(sourceTree)) fail('CORE_RETIREMENT_PREPARE_TREE_UNPROVEN');
  const records = capturedSources(expectedMain);
  const nonce = randomBytes(16).toString('hex');
  const directory = join(STAGING, 'CoreRetirementPrepared-' + expectedMain + '-' + nonce);
  const bootstrapPath = join(directory, 'core-retirement-bootstrap.exe');
  const input = { expectedMain, sourceTree, operatorSid: identity.sid, records,
    sourceProof: currentSourceProof(expectedMain, sourceTree, records), packageNonce: nonce,
    preparedAtUtc: new Date().toISOString(), bootstrapPath, originalSourceFence };
  create(directory);
  const sources = join(directory, 'source'), headers = join(directory, 'headers'), output = join(directory, 'output');
  create(sources); create(headers); create(output);
  const expectedInputs = new Map();
  function capturedWrite(path, bytes) {
    const body = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes, 'utf8');
    exclusive(path, body); expectedInputs.set(path, { path, bytes: body.length, sha256: sha(body) });
  }
  for (const record of records) {
    const destination = join(sources, ...record.path.split('/'));
    const parts = record.path.split('/').slice(0, -1);
    let parent = sources;
    for (const part of parts) {
      parent = join(parent, part);
      try { create(parent); } catch (error) { if (error.code !== 'EEXIST') throw error; physicalDirectory(parent); }
    }
    capturedWrite(destination, Buffer.from(record.contentBase64, 'base64'));
  }
  const manifest = buildCoreRetirementSourceManifestV1(input);
  const manifestPath = join(headers, 'Stephanos.CoreRetirement.ManifestV1');
  capturedWrite(manifestPath, manifest.manifestBytes);
  const guardPath = join(output, 'core-retirement-guard.exe');
  const nativeReceipts = [];
  function native(target) {
    const script = buildCoreRetirementCapturedBuildInvocationV1({ directory, target, expectedInputs: [...expectedInputs.values()] });
    const text = windows(script, directory);
    const lines = text.split(/\r?\n/).filter(Boolean);
    const receipt = JSON.parse(lines.at(-1));
    const expectedImage = target === 'Guard' ? guardPath : bootstrapPath;
    // Package only this captured read, whose digest is bound to the compiler
    // receipt. A later path replacement cannot substitute unchecked bytes.
    const imageBytes = readFileSync(expectedImage);
    if (receipt.installed !== false || receipt.target !== target || receipt.sourceBeforeAfterStable !== true
      || receipt.compilerDescendantsExited !== true || typeof receipt.imagePath !== 'string'
      || resolve(receipt.imagePath).toLowerCase() !== resolve(expectedImage).toLowerCase()
      || receipt.sha256 !== sha(imageBytes)
      || !/^[a-f0-9]{64}$/.test(receipt.compilerSha256 || '')) fail('CORE_RETIREMENT_NATIVE_BUILD_RECEIPT_UNPROVEN');
    nativeReceipts.push(receipt);
    return imageBytes;
  }
  const guardBytes = native('Guard');
  const pkg = buildCoreRetirementPackageV1({ ...input, guardBytes });
  capturedWrite(join(headers, 'SovereignCoreRetirementConfigV1.h'), pkg.configHeader);
  capturedWrite(join(headers, 'SovereignCoreRetirementPackageV1.h'), pkg.packageHeader);
  const bootstrapBytes = native('Bootstrap');
  sameCapture(records, expectedMain);
  const candidate = buildCoreRetirementArtifactV1({ ...input, guardBytes, bootstrapBytes });
  const { guardBytes: ignoredGuard, bootstrapBytes: ignoredBootstrap, manifestBytes: ignoredManifest, ...binding } = candidate;
  const receipt = { ...binding, directory, bootstrapPath, guardPath,
    preparedAtUtc: new Date().toISOString(), actualNormalBuildCompleted: true,
    compilerSha256: nativeReceipts[0].compilerSha256, nativeReceipts, windowsApprovalRequested: false,
    protectedSourceQualificationProven: false, protectedRuntimeHandshakeProven: false,
    lockAccessed: false, lockRetired: false, coreStartRequested: false };
  exclusive(join(directory, 'source-capture.json'), JSON.stringify(input));
  exclusive(join(directory, 'artifact-binding.json'), JSON.stringify(receipt, null, 2) + '\n');
  return Object.freeze(receipt);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    if (process.argv.length !== 4 || process.argv[2] !== '--prepare') fail('CORE_RETIREMENT_PREPARE_ARGUMENTS_REFUSED');
    process.stdout.write(JSON.stringify(prepareCoreRetirementArtifactsV1(process.argv[3]), null, 2) + '\n');
  } catch (error) {
    process.stderr.write(JSON.stringify({ finalVerdict: 'CORE_RETIREMENT_ARTIFACT_PREPARATION_HELD',
      blocker: error.code || 'CORE_RETIREMENT_PREPARATION_UNPROVEN', installed: false, elevationPerformed: false }) + '\n');
    process.exitCode = 2;
  }
}
