// Disposable Windows kernel semantics only. Copies a fixed benign native OS
// image but never executes it, requests UAC, installs, or grants qualification.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { win32 } from 'node:path';
import test from 'node:test';
import { buildOwnerObserverInstallerApprovalInvocationV1 as approvalParent }
  from './build-sovereign-owner-observer-artifacts-v1.mjs';

const script = String.raw`$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$root=__FIXTURE_ROOT__
[IO.File]::WriteAllText((Join-Path $root 'TEST_ONLY_DO_NOT_INSTALL.json'),'{"testOnly":true,"executed":false,"installed":false}')
$source='C:\Windows\System32\where.exe'
if(-not [IO.File]::Exists($source)){throw 'FIXTURE_FIXED_NATIVE_IMAGE_UNAVAILABLE'}
$name=[Reflection.AssemblyName]::new('Stephanos.EntryCustodyFixtureV1')
$assembly=[AppDomain]::CurrentDomain.DefineDynamicAssembly($name,[Reflection.Emit.AssemblyBuilderAccess]::Run)
$builder=$assembly.DefineDynamicModule('Native').DefineType('Stephanos.EntryCustodyFixtureV1',[Reflection.TypeAttributes]'Public,Abstract,Sealed')
foreach($row in @(
 @('CreateFileW',[IntPtr],[type[]]@([string],[uint32],[uint32],[IntPtr],[uint32],[uint32],[IntPtr])),
 @('GetFileInformationByHandle',[bool],[type[]]@([IntPtr],[IntPtr])),
 @('CreateFileMappingW',[IntPtr],[type[]]@([IntPtr],[IntPtr],[uint32],[uint32],[uint32],[string])),
 @('MapViewOfFile',[IntPtr],[type[]]@([IntPtr],[uint32],[uint32],[uint32],[UIntPtr])),
 @('UnmapViewOfFile',[bool],[type[]]@([IntPtr])),
 @('MoveFileExW',[bool],[type[]]@([string],[string],[uint32])),
 @('CreateHardLinkW',[bool],[type[]]@([string],[string],[IntPtr])),
 @('CloseHandle',[bool],[type[]]@([IntPtr])),
 @('GetLastError',[uint32],[type[]]@())
)){
 $method=$builder.DefinePInvokeMethod($row[0],'C:\Windows\System32\kernel32.dll',$row[0],[Reflection.MethodAttributes]'Public,Static,PinvokeImpl',
  [Reflection.CallingConventions]::Standard,$row[1],$row[2],[Runtime.InteropServices.CallingConvention]::Winapi,[Runtime.InteropServices.CharSet]::Unicode)
 $method.SetImplementationFlags([Reflection.MethodImplAttributes]::PreserveSig)
}
$api=$builder.CreateType();$invalid=[IntPtr]::new(-1)
function Require([bool]$value,[string]$code){if(-not $value){throw $code}}
function Close-Native([IntPtr]$value){if($value -ne [IntPtr]::Zero -and $value -ne $invalid){Require ($api::CloseHandle($value)) 'FIXTURE_HANDLE_CLOSE_FAILED'}}
function Info([IntPtr]$handle){
 $data=[Runtime.InteropServices.Marshal]::AllocHGlobal(52)
 try{
  Require ($api::GetFileInformationByHandle($handle,$data)) 'FIXTURE_INFO_UNPROVEN'
  return @([Runtime.InteropServices.Marshal]::ReadInt32($data,0),[Runtime.InteropServices.Marshal]::ReadInt32($data,28),
   [Runtime.InteropServices.Marshal]::ReadInt32($data,40),[Runtime.InteropServices.Marshal]::ReadInt32($data,44),[Runtime.InteropServices.Marshal]::ReadInt32($data,48))
 }finally{[Runtime.InteropServices.Marshal]::FreeHGlobal($data)}
}
function Pin-Parents([string]$file){
 $handles=[Collections.Generic.List[IntPtr]]::new();$parents=[Collections.Generic.Stack[string]]::new()
 for($current=[IO.Path]::GetDirectoryName($file);$null -ne $current -and $current -ne '';$current=[IO.Path]::GetDirectoryName($current)){$parents.Push($current)}
 try{
  while($parents.Count){
   $handle=$api::CreateFileW($parents.Pop(),2147483648,3,[IntPtr]::Zero,3,0x02200000,[IntPtr]::Zero)
   Require ($handle -ne $invalid) 'FIXTURE_ANCESTOR_OPEN_UNPROVEN';$handles.Add($handle)
   $info=Info $handle
   Require (($info[0] -band 0x400) -eq 0 -and ($info[0] -band 0x10) -ne 0) 'FIXTURE_ANCESTOR_REPARSE_REFUSED'
  }
  return ,$handles
 }catch{for($i=$handles.Count-1;$i -ge 0;$i--){Close-Native $handles[$i]};throw}
}
function Hash-Pin([IntPtr]$handle){
 $safe=[Microsoft.Win32.SafeHandles.SafeFileHandle]::new($handle,$false)
 $stream=[IO.FileStream]::new($safe,[IO.FileAccess]::Read);$hash=[Security.Cryptography.SHA256]::Create()
 try{$stream.Position=0;return ([BitConverter]::ToString($hash.ComputeHash($stream))).Replace('-','').ToLowerInvariant()}
 finally{$hash.Dispose();$stream.Dispose();$safe.Dispose()}
}
$passed=[Collections.Generic.List[string]]::new()
# Each mapping retains writable capability after its original file handle closes.
foreach($mode in @('section','section-and-view','view-only')){
 $file=Join-Path $root ($mode+'.exe');[IO.File]::Copy($source,$file)
 $writer=$api::CreateFileW($file,3221225472,7,[IntPtr]::Zero,3,0,[IntPtr]::Zero)
 Require ($writer -ne $invalid) 'FIXTURE_WRITER_OPEN_UNPROVEN'
 $mapping=[IntPtr]::Zero;$view=[IntPtr]::Zero;$reader=$invalid
 try{
  $mapping=$api::CreateFileMappingW($writer,[IntPtr]::Zero,4,0,0,$null)
  Require ($mapping -ne [IntPtr]::Zero) 'FIXTURE_MAPPING_UNPROVEN'
  if($mode -ne 'section'){$view=$api::MapViewOfFile($mapping,2,0,0,[UIntPtr]::Zero);Require ($view -ne [IntPtr]::Zero) 'FIXTURE_VIEW_UNPROVEN'}
  Close-Native $writer;$writer=$invalid
  if($mode -eq 'view-only'){Close-Native $mapping;$mapping=[IntPtr]::Zero}
  $reader=$api::CreateFileW($file,2147483648,1,[IntPtr]::Zero,3,0x00200000,[IntPtr]::Zero);$errorCode=$api::GetLastError()
  Require ($reader -eq $invalid -and $errorCode -eq 32) 'FIXTURE_WRITABLE_MAPPING_NOT_REFUSED'
  if($view -eq [IntPtr]::Zero){$view=$api::MapViewOfFile($mapping,2,0,0,[UIntPtr]::Zero);Require ($view -ne [IntPtr]::Zero) 'FIXTURE_LATER_VIEW_UNPROVEN'}
  $old=[Runtime.InteropServices.Marshal]::ReadByte($view,128)
  [Runtime.InteropServices.Marshal]::WriteByte($view,128,($old -bxor 1))
  Require ([Runtime.InteropServices.Marshal]::ReadByte($view,128) -eq ($old -bxor 1)) 'FIXTURE_MAPPING_NOT_ACTUALLY_WRITABLE'
  [Runtime.InteropServices.Marshal]::WriteByte($view,128,$old)
 }finally{Close-Native $reader;Close-Native $writer;if($view -ne [IntPtr]::Zero){Require ($api::UnmapViewOfFile($view)) 'FIXTURE_UNMAP_FAILED'};Close-Native $mapping}
 $reader=$api::CreateFileW($file,2147483648,1,[IntPtr]::Zero,3,0x00200000,[IntPtr]::Zero)
 Require ($reader -ne $invalid) 'FIXTURE_RELEASED_MAPPING_STILL_REFUSED';Close-Native $reader
 $passed.Add('retained-'+$mode+'-refused')
}
$parent=Join-Path $root 'entry';New-Item -ItemType Directory -Path $parent|Out-Null
$file=Join-Path $parent 'benign.exe';[IO.File]::Copy($source,$file)
$hash=[Security.Cryptography.SHA256]::Create()
try{$expected=([BitConverter]::ToString($hash.ComputeHash([IO.File]::ReadAllBytes($file)))).Replace('-','').ToLowerInvariant()}finally{$hash.Dispose()}
$parents=Pin-Parents $file;$pin=$invalid
try{
 $pin=$api::CreateFileW($file,2147483648,1,[IntPtr]::Zero,3,0x00200000,[IntPtr]::Zero)
 Require ($pin -ne $invalid) 'FIXTURE_ENTRY_PIN_UNPROVEN'
 $before=Info $pin;Require (($before[0] -band 0x410) -eq 0 -and $before[2] -eq 1) 'FIXTURE_REGULAR_ENTRY_UNPROVEN'
 Require ((Hash-Pin $pin) -ceq $expected) 'FIXTURE_INITIAL_HASH_MISMATCH'
 $writer=$api::CreateFileW($file,1073741824,7,[IntPtr]::Zero,3,0,[IntPtr]::Zero);$writeError=$api::GetLastError()
 if($writer -ne $invalid){Close-Native $writer};Require ($writer -eq $invalid -and $writeError -eq 32) 'FIXTURE_PINNED_WRITE_NOT_REFUSED'
 Require (-not $api::MoveFileExW($file,($file+'.moved'),0)) 'FIXTURE_ENTRY_RENAME_NOT_REFUSED'
 Require (-not $api::MoveFileExW($parent,($parent+'-moved'),0)) 'FIXTURE_ANCESTOR_RENAME_NOT_REFUSED'
 Require ((Hash-Pin $pin) -ceq $expected -and ((Info $pin) -join ':') -ceq ($before -join ':')) 'FIXTURE_SAME_OBJECT_HASH_CHANGED'
 $passed.Add('same-object-hash-and-write-rename-refusal')
 Require ($api::CreateHardLinkW(($file+'.alias'),$file,[IntPtr]::Zero)) 'FIXTURE_HARDLINK_CREATE_UNPROVEN'
 Require ((Info $pin)[2] -eq 2) 'FIXTURE_ALIAS_NOT_DETECTED_ON_RETAINED_HANDLE'
 $aliasWriter=$api::CreateFileW(($file+'.alias'),1073741824,7,[IntPtr]::Zero,3,0,[IntPtr]::Zero)
 if($aliasWriter -ne $invalid){Close-Native $aliasWriter};Require ($aliasWriter -eq $invalid) 'FIXTURE_ALIAS_WRITE_NOT_REFUSED'
 $passed.Add('hardlink-readback-refuses-single-link-contract')
}finally{Close-Native $pin;for($i=$parents.Count-1;$i -ge 0;$i--){Close-Native $parents[$i]}}
$target=Join-Path $root 'junction-target';New-Item -ItemType Directory -Path $target|Out-Null
$junction=Join-Path $root 'junction';New-Item -ItemType Junction -Path $junction -Target $target|Out-Null
$refused=$false
try{$unexpected=Pin-Parents (Join-Path $junction 'benign.exe');for($i=$unexpected.Count-1;$i -ge 0;$i--){Close-Native $unexpected[$i]}}
catch{$refused=$_.Exception.Message -ceq 'FIXTURE_ANCESTOR_REPARSE_REFUSED'}
Require $refused 'FIXTURE_REPARSE_ANCESTOR_NOT_REFUSED';$passed.Add('reparse-ancestor-refused')
[Console]::WriteLine('{"passed":["'+($passed.ToArray() -join '","')+'"],"executed":false,"uacRequested":false,"installed":false,"qualificationGranted":false}')
`;

const literal = value => "'" + value.replaceAll("'", "''") + "'";
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
function removeFixture(directory, parent, pattern) {
  const absolute = win32.resolve(directory);
  assert.equal(win32.dirname(absolute).toLowerCase(), win32.resolve(parent).toLowerCase());
  assert.match(win32.basename(absolute), pattern);
  assert.equal(lstatSync(absolute).isSymbolicLink(), false);
  const physical = realpathSync(absolute);
  assert.equal(physical.toLowerCase(), absolute.toLowerCase());
  assert.equal(win32.dirname(physical).toLowerCase(), realpathSync(parent).toLowerCase());
  rmSync(absolute, { recursive: true, force: false });
}
function windows(source, input) {
  const encoded = Buffer.from(source, 'utf16le').toString('base64');
  assert.ok(encoded.length < 30000, 'literal native fixture must fit the Windows command line');
  try {
    return execFileSync('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
      { input, encoding: 'utf8', windowsHide: true, timeout: 20000, maxBuffer: 65536, stdio: ['pipe', 'pipe', 'pipe'] });
  } catch (error) {
    throw new Error('Actual entry-custody fixture failed: ' + String(error.stderr || error.code).slice(0, 10000));
  }
}

test('strict Windows entry pins exclude retained mapped writers and retain file custody',
  { skip: process.platform !== 'win32' }, () => {
    const directory = win32.join(tmpdir(), 'OwnerObserverEntryCustodyFixture-' + randomBytes(16).toString('hex'));
    mkdirSync(directory);
    try {
      const output = windows(script.replace('__FIXTURE_ROOT__', literal(directory)));
      const result = JSON.parse(output.trim());
      assert.deepEqual(result.passed, ['retained-section-refused', 'retained-section-and-view-refused',
        'retained-view-only-refused', 'same-object-hash-and-write-rename-refusal',
        'hardlink-readback-refuses-single-link-contract', 'reparse-ancestor-refused']);
      for (const key of ['executed', 'uacRequested', 'installed', 'qualificationGranted']) assert.equal(result[key], false);
    } finally {
      removeFixture(directory, tmpdir(), /^OwnerObserverEntryCustodyFixture-[a-f0-9]{32}$/);
    }
  });

const staging = 'C:\\Users\\Stephan Callear\\.codex\\tmp';
const head = 'a'.repeat(40);
const request = () => ({ directory: win32.join(staging, 'OwnerObserverPrepared-' + head + '-' + 'b'.repeat(32)),
  expectedMain: head, operatorSid: 'S-1-5-21-1-2-3-1001', installerSha256: 'c'.repeat(64) });

test('approval parent refuses malformed or coercible interpolation fields and bounds its command', () => {
  let coerced = 0;
  const hostile = { toString() { coerced++; throw new Error('UNSAFE_COERCION'); } };
  for (const value of [undefined, {}, { ...request(), directory: 'C:\\unqualified.exe' },
    { ...request(), directory: request().directory + '\\..\\redirected' },
    { ...request(), expectedMain: 'd'.repeat(40) }]) {
    assert.throws(() => approvalParent(value), /OWNER_OBSERVER_APPROVAL_PARENT_REQUEST_REFUSED/);
  }
  for (const key of ['directory', 'expectedMain', 'operatorSid', 'installerSha256']) {
    for (const value of [null, 5, [], hostile]) {
      assert.throws(() => approvalParent({ ...request(), [key]: value }), /OWNER_OBSERVER_APPROVAL_PARENT_REQUEST_REFUSED/);
    }
  }
  assert.equal(coerced, 0);
  assert.ok(Buffer.from(approvalParent(request()), 'utf16le').toString('base64').length <= 30000);
  assert.throws(() => approvalParent({ ...request(), operatorSid: 'S-1-5-21-' + '1'.repeat(20000) + '-2-3-1001' }),
    /OWNER_OBSERVER_APPROVAL_PARENT_COMMAND_BOUND/);
});

// Parse the whole generated parent. Execute ONLY its exact pin/hash prefix,
// deliberately excluding actual-token admission and the ShellExecuteEx block.
// This fixture therefore proves no approval, source qualification or launch.
const prefixProbe = String.raw`$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue';$PSModuleAutoLoadingPreference='None'
$source=[Console]::In.ReadToEnd();if($source.Length -gt 20000){throw 'FIXTURE_PARENT_SOURCE_BOUND'}
$tokens=$null;$errors=$null;$ast=[Management.Automation.Language.Parser]::ParseInput($source,[ref]$tokens,[ref]$errors)
if($errors.Count){throw 'FIXTURE_PARENT_PARSE_FAILED'}
$functions=@($ast.FindAll({param($node) $node -is [Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -ceq 'script:New-SovereignOwnerObservationPinApiV1'},$true))
if($functions.Count -ne 1){throw 'FIXTURE_EXACT_PIN_PRIMITIVE_REQUIRED'}
$start=$source.IndexOf('$native=New-SovereignOwnerObservationPinApiV1',[StringComparison]::Ordinal)
$end=$source.IndexOf('$name=[Reflection.AssemblyName]::new(''Stephanos.OwnerObserverApprovalParentV1'')',[StringComparison]::Ordinal)
if($start -lt 0 -or $end -le $start){throw 'FIXTURE_EXACT_PRE_LAUNCH_PREFIX_REQUIRED'}
$prefix=$functions[0].Extent.Text+[Environment]::NewLine+$source.Substring($start,$end-$start)
if($prefix.Contains('ShellExecuteEx') -or $prefix.Contains('runas')){throw 'FIXTURE_LAUNCH_PREFIX_FORBIDDEN'}
. ([ScriptBlock]::Create($prefix))
Test-ApprovalParentDigestV1
$denied=$false;try{$writer=[IO.File]::Open($image,'Open','Write','ReadWrite,Delete');$writer.Dispose()}catch{$denied=$true}
if(-not $denied){throw 'FIXTURE_PARENT_WRITE_NOT_DENIED'}
$parent=[IO.Path]::GetDirectoryName($image);$denied=$false
try{[IO.Directory]::Move($parent,$parent+'-moved')}catch{$denied=$true}
if(-not $denied){throw 'FIXTURE_PARENT_RENAME_NOT_DENIED'}
$saved=$entryIdentity;$entryIdentity='TEST_ONLY_CHANGED_FILE_ID';$refused=$false
try{Test-ApprovalParentDigestV1}catch{$refused=$_.Exception.Message -ceq 'APPROVAL_PARENT_ENTRY_IDENTITY_CHANGED'}
$entryIdentity=$saved;if(-not $refused){throw 'FIXTURE_PARENT_IDENTITY_NOT_REVALIDATED'}
Test-ApprovalParentDigestV1
[Console]::Write('ACTUAL_PARENT_PREFIX_PIN_HASH_PASS;tokenAdmissionExercised=false;uacRequested=false')
`;

test('actual generated approval parent parses and retains harmless pre-launch pins and hash checks',
  { skip: process.platform !== 'win32' }, () => {
    mkdirSync(staging, { recursive: true });
    const directory = win32.join(staging, 'OwnerObserverPrepared-' + head + '-' + randomBytes(16).toString('hex'));
    mkdirSync(directory);
    try {
      const output = win32.join(directory, 'output'); mkdirSync(output);
      const bytes = readFileSync('C:\\Windows\\System32\\where.exe');
      writeFileSync(win32.join(output, 'observer-installer.exe'), bytes, { flag: 'wx' });
      writeFileSync(win32.join(directory, 'TEST_ONLY_DO_NOT_INSTALL.json'), '{"testOnly":true,"installed":false}', { flag: 'wx' });
      const generated = approvalParent({ ...request(), directory, installerSha256: sha256(bytes) });
      assert.equal(windows(prefixProbe, generated), 'ACTUAL_PARENT_PREFIX_PIN_HASH_PASS;tokenAdmissionExercised=false;uacRequested=false');
      const mismatched = approvalParent({ ...request(), directory, installerSha256: 'f'.repeat(64) });
      assert.throws(() => windows(prefixProbe, mismatched), /APPROVAL_PARENT_IMAGE_CHANGED/);
    } finally {
      removeFixture(directory, staging, new RegExp('^OwnerObserverPrepared-' + head + '-[a-f0-9]{32}$'));
    }
  });
