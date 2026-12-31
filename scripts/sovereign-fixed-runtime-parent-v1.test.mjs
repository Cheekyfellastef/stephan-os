import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import {FIXED_MAILBOX_NATIVE_EVIDENCE_RUNTIME_PROFILE_V1, consumeFixedRuntimePrelaunchExclusionV1, consumeFixedRuntimeTerminalProvenanceV1, executeFixedMaintenanceRuntimeV1, executeFixedSourceTaskRuntimeV1} from './sovereign-fixed-runtime-parent-v1.mjs';
import {observeCurrentFixedRuntimeInstallationV1, observeCurrentFixedRuntimeQualificationV1} from './sovereign-fixed-runtime-install-current-v1.mjs';

test('child JSON copies and caller qualification cannot mint native provenance', async () => {
  const binding={requestId:'fixture-request-123',sourceHead:'a'.repeat(40),custodyRecordSha256:'b'.repeat(64),nativeRecordId:26};
  for(const value of [{executionCustodyReleased:true}, Object.freeze({executionCustodyReleased:true}), JSON.parse('{"executionCustodyReleased":true}')]) {
    assert.equal(consumeFixedRuntimeTerminalProvenanceV1(value,binding),false);
  }
  const result=await executeFixedMaintenanceRuntimeV1({ok:true,dispatchAllowed:true,profiles:['MAINTENANCE_GOAL_BUILDER_V1']},binding,{onPrepared:()=>true});
  assert.equal(result.reason,'FIXED_RUNTIME_FRESH_QUALIFICATION_REQUIRED');
  assert.equal(result.taskRootCreated,false);
  assert.equal(consumeFixedRuntimePrelaunchExclusionV1({...result},binding),false);
  assert.equal(consumeFixedRuntimePrelaunchExclusionV1(result,binding),true);
  assert.equal(consumeFixedRuntimePrelaunchExclusionV1(result,binding),false);
  assert.equal(consumeFixedRuntimeTerminalProvenanceV1(result,binding),false);
});


test('a mutable or nonprimitive caller binding cannot issue a cross-task exclusion', async () => {
  const binding={requestId:'fixture-original',sourceHead:'a'.repeat(40),custodyRecordSha256:'b'.repeat(64),nativeRecordId:26,actionId:'task-a',missionId:'mission-a',claimSha256:'c'.repeat(64)};
  const original={...binding};
  const result=await executeFixedSourceTaskRuntimeV1({ok:true},binding);
  binding.actionId='task-b';
  assert.equal(consumeFixedRuntimePrelaunchExclusionV1(result,binding),false);
  const again=await executeFixedSourceTaskRuntimeV1({ok:true},original);
  assert.equal(consumeFixedRuntimePrelaunchExclusionV1(again,original),true);
  const bad=await executeFixedSourceTaskRuntimeV1({ok:true},{...original,actionId:{toString:()=>original.actionId}});
  assert.equal(bad.reason,'FIXED_RUNTIME_PRIMITIVE_BINDING_REQUIRED');
});


test('isolated actual parent protocol preserves zero across refusal cancellation late binding and input mutation', () => {
  const output=execFileSync(process.execPath,['--experimental-vm-modules',fileURLToPath(new URL('./fixtures/sovereign-fixed-runtime-parent-protocol-fixture-v1.mjs',import.meta.url))],{encoding:'utf8',timeout:10000,windowsHide:true});
  const result=JSON.parse(output);
  assert.equal(result.cases,27);assert.equal(result.nativeExecuted,false);assert.equal(result.productionQualification,false);
});

test('actual inspector preserves closed denials and the same governor sample without qualifying failure', () => {
  const output=execFileSync(process.execPath,['--experimental-vm-modules',fileURLToPath(new URL('./fixtures/sovereign-fixed-runtime-inspection-diagnostics-fixture-v1.mjs',import.meta.url))],{encoding:'utf8',timeout:10000,windowsHide:true});
  const result=JSON.parse(output);
  assert.equal(result.cases,59);assert.equal(result.nativeExecuted,false);assert.equal(result.productionQualification,false);
});


test('fixed runtime commissioning observation separates missing, present, restart-required and qualified', () => {
  const head='a'.repeat(40), hash='b'.repeat(64);
  const missing=observeCurrentFixedRuntimeInstallationV1(head,{platform:'win32',
    inspectPresence:()=>({ok:false,reason:'FIXED_RUNTIME_CURRENT_INSTALLATION_MISSING'})});
  assert.deepEqual(missing,{ok:true,state:'MISSING',reason:'FIXED_RUNTIME_CURRENT_INSTALLATION_MISSING',installed:false,sourceHead:head});
  const present=observeCurrentFixedRuntimeInstallationV1(head,{platform:'win32',
    inspectPresence:()=>({ok:true,installed:true,sourceHead:head,helperSha256:hash,manifestSha256:'c'.repeat(64)})});
  assert.equal(present.ok,true);assert.equal(present.state,'PRESENT');assert.equal(present.installed,true);
  const restart=observeCurrentFixedRuntimeQualificationV1(head,{platform:'win32',
    inspectQualification:()=>({ok:false,reason:'RUNTIME_PENDING_LATER_BOOT_UNPROVEN'})});
  assert.deepEqual(restart,{ok:true,state:'RESTART_REQUIRED',reason:'RUNTIME_PENDING_LATER_BOOT_UNPROVEN',qualified:false,sourceHead:head});
  const qualified=observeCurrentFixedRuntimeQualificationV1(head,{platform:'win32',
    inspectQualification:()=>({ok:true,dispatchAllowed:true,sourceHead:head})});
  assert.deepEqual(qualified,{ok:true,state:'QUALIFIED',reason:'',qualified:true,sourceHead:head});
});

test('fixed runtime commissioning observation refuses wrong identity and unrelated denial', () => {
  const head='a'.repeat(40);
  const wrong=observeCurrentFixedRuntimeInstallationV1(head,{platform:'win32',
    inspectPresence:()=>({ok:true,installed:true,sourceHead:'d'.repeat(40),helperSha256:'b'.repeat(64),manifestSha256:'c'.repeat(64)})});
  assert.equal(wrong.ok,false);assert.equal(wrong.reason,'FIXED_RUNTIME_PENDING_IDENTITY_UNPROVEN');
  const blocked=observeCurrentFixedRuntimeQualificationV1(head,{platform:'win32',
    inspectQualification:()=>({ok:false,reason:'FIXED_RUNTIME_RESOURCE_GOVERNOR_HOLD'})});
  assert.equal(blocked.ok,false);assert.equal(blocked.state,'BLOCKED');assert.equal(blocked.reason,'FIXED_RUNTIME_RESOURCE_GOVERNOR_HOLD');
});

test('current-main fixed runtime preparer stays fixed-source and carries no restart or arbitrary shell surface', () => {
  const source=readFileSync(fileURLToPath(new URL('./sovereign-fixed-runtime-install-current-v1.mjs',import.meta.url)),'utf8');
  assert.match(source,/FIXED_RUNTIME_SOURCE_PATHS_V1/);
  assert.match(source,/buildFixedRuntimeInstallerCandidateV1/);
  assert.match(source,/rev-parse', expectedMain \+ ':' \+ relative/);
  assert.match(source,/cat-file', 'blob', blobSha/);
  assert.match(source,/hash-object', '--path=' \+ relative, '--stdin/);
  assert.match(source,/input: physicalBytes/);
  assert.match(source,/materializedBlobSha !== expectedBlobSha/);
  assert.match(source,/return hash\(physicalBytes\)/);
  assert.match(source,/materializedSha256/);
  assert.match(source,/FIXED_RUNTIME_INSTALL_SOURCE_MATERIALIZATION_CHANGED/);
  assert.doesNotMatch(source,/Buffer\.from\(actual\)\.equals\(expectedBytes\)/);
  assert.match(source,/writeFileFn\(candidate\.payloadPath, payload, \{ flag: 'wx', mode: 0o600 \}\)/);
  assert.doesNotMatch(source,/cmd\.exe|Invoke-Expression|Restart-Computer|Stop-Computer|shutdown\.exe|git\s+reset|git\s+clean|git\s+push/i);
});


test('mailbox native evidence fixed profile is inspectable but remains pre-job fail-closed', () => {
  assert.deepEqual(FIXED_MAILBOX_NATIVE_EVIDENCE_RUNTIME_PROFILE_V1,{
    profile:'CANONICAL_MAILBOX_NATIVE_EVIDENCE_V1',signerCommissioned:false,dispatchAllowed:false,reason:'NATIVE_ROTATION_PRODUCER_UNQUALIFIED',
  });
  const host=readFileSync(fileURLToPath(new URL('./windows/SovereignFixedRuntimeHostV1.cs',import.meta.url)),'utf8');
  const parent=readFileSync(fileURLToPath(new URL('./sovereign-fixed-runtime-parent-v1.mjs',import.meta.url)),'utf8');
  assert.equal(host.includes('Profiles=new string[]{"MAINTENANCE_GOAL_BUILDER_V1","SPATIAL_WORKSPACE_PREPARE_V1","SOURCE_TASK_V1","CANONICAL_MAILBOX_NATIVE_EVIDENCE_V1"}'),true);
  assert.equal(host.includes('if(mailboxNativeEvidence) throw new InvalidOperationException("NATIVE_ROTATION_PRODUCER_UNQUALIFIED")'),true);
  assert.ok(host.indexOf('if(mailboxNativeEvidence) throw new InvalidOperationException("NATIVE_ROTATION_PRODUCER_UNQUALIFIED")') < host.indexOf('job=CreateJobObjectW'));
  assert.doesNotMatch(parent,/executeFixedMailboxNativeEvidenceRuntimeV1/);
  assert.doesNotMatch(parent,/generateKeyPairSync|privateKey|private-key/i);
});


test('native frame canonical wire denies escaped JSON aliases before parsing', () => {
  const host=readFileSync(fileURLToPath(new URL('./windows/SovereignFixedRuntimeHostV1.cs',import.meta.url)),'utf8');
  const denial=host.indexOf('RUNTIME_FRAME_ESCAPED_WIRE_FORBIDDEN');
  const decoder=host.indexOf('parser.DeserializeObject(raw)');
  assert.ok(denial>0 && decoder>denial, 'escaped wire rejected before JSON dictionary');
});

test('real Windows fixed runtime parser rejects escaped JSON property aliases', {skip:process.platform!=='win32'}, () => {
  const script=String.raw`$ErrorActionPreference='Stop'
$root=(Get-Location).Path
$names=@('SovereignCoreJobCustodyV1.cs','SovereignFixedRuntimeJobV1.cs','SovereignFixedRuntimeIdentityV1.cs','SovereignFixedRuntimeAuthorityV1.cs','SovereignFixedRuntimeHostV1.cs','SovereignFixedRuntimeSourceV1.cs')
$src=($names|ForEach-Object{[IO.File]::ReadAllText((Join-Path $root ('scripts\windows\'+$_)))}) -join [Environment]::NewLine
Add-Type -TypeDefinition $src -ReferencedAssemblies 'System.Web.Extensions','System.Core','System.Management'
$h=@'
public static class StephanosFrameAliasRegressionV1 {
 public static string Check(System.Reflection.MethodInfo parser,string json) {
  try{return parser.Invoke(null,new object[]{json})==null?"NULL":"ACCEPTED";}
  catch(System.Reflection.TargetInvocationException e){return "REJECT:"+e.InnerException.Message;}
 }
}
'@
Add-Type -TypeDefinition $h
$parser=[Stephanos.Sovereign.CoreJobCustodyV1].GetMethod('ParseFixedRuntimeRequestV1',[Reflection.BindingFlags]'NonPublic,Static')
$sha=([BitConverter]::ToString(([Security.Cryptography.SHA256]::Create()).ComputeHash([byte[]]@()))).Replace('-','').ToLowerInvariant()
$f=[ordered]@{SchemaVersion='stephanos.fixed-runtime-request.v1';RequestId='mailboxnative-2315-review';Profile='CANONICAL_MAILBOX_NATIVE_EVIDENCE_V1';RuntimeSourceHead='a'*40;InstallationSourceHead='a'*40;SourceProofSha256='b'*64;OwnerPid=$PID;TaskFrameBase64='';TaskBindingSha256=$sha}
$json=ConvertTo-Json -InputObject $f -Compress -Depth 5
$canonical='"Profile":"CANONICAL_MAILBOX_NATIVE_EVIDENCE_V1"'
if(-not $json.Contains($canonical)){throw 'CANONICAL_FRAME_MISSING'}
$cases=@(
@{input=$json;expected='ACCEPTED'},
@{input=$json.Replace($canonical,'"Profile":"SOURCE_TASK_V1","Profile":"CANONICAL_MAILBOX_NATIVE_EVIDENCE_V1"');expected='REJECT:RUNTIME_FRAME_DUPLICATE_FIELD'},
@{input=$json.Replace($canonical,'"Profile":"CANONICAL_MAILBOX_NATIVE_EVIDENCE_V1","\u0050rofile":"SOURCE_TASK_V1"');expected='REJECT:RUNTIME_FRAME_ESCAPED_WIRE_FORBIDDEN'},
@{input=$json.Replace($canonical,'"\u0050rofile":"SOURCE_TASK_V1","Profile":"CANONICAL_MAILBOX_NATIVE_EVIDENCE_V1"');expected='REJECT:RUNTIME_FRAME_ESCAPED_WIRE_FORBIDDEN'},
@{input=$json.Replace('"SchemaVersion":','"\u0053chemaVersion":');expected='REJECT:RUNTIME_FRAME_ESCAPED_WIRE_FORBIDDEN'},
@{input=$json.Replace('"TaskFrameBase64":','"\u0054askFrameBase64":');expected='REJECT:RUNTIME_FRAME_ESCAPED_WIRE_FORBIDDEN'}
)
foreach($item in $cases){$actual=[StephanosFrameAliasRegressionV1]::Check($parser,[string]$item.input);if($actual -cne $item.expected){throw ('FRAME_ALIAS_REGRESSION_FAILED:'+ $item.expected+':'+$actual)}}
Write-Output 'RUNTIME_FRAME_ESCAPED_KEY_REGRESSION_PASS_6_OF_6'`;
  const output=execFileSync('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
    ['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-Command',script],
    {cwd:fileURLToPath(new URL('../',import.meta.url)),encoding:'utf8',windowsHide:true,timeout:30000,maxBuffer:65536});
  assert.match(output,/RUNTIME_FRAME_ESCAPED_KEY_REGRESSION_PASS_6_OF_6/);
});


test('Core native orphan input prerequisite is private read-only and never dispatches recovery',()=>{
  const host=readFileSync(fileURLToPath(new URL('./windows/SovereignFixedRuntimeHostV1.cs',import.meta.url)),'utf8');
  const job=readFileSync(fileURLToPath(new URL('./windows/SovereignFixedRuntimeJobV1.cs',import.meta.url)),'utf8');
  const identity=readFileSync(fileURLToPath(new URL('./windows/SovereignFixedRuntimeIdentityV1.cs',import.meta.url)),'utf8');
  const from=job.indexOf('sealed class CoreOrphanLockRecordV1'),to=job.indexOf('static uint RuntimeConsoleCreationFlagV1(',from);
  const idFrom=identity.indexOf('static string CoreOrphanFixedLockPathV1('),idTo=identity.indexOf('static DateTime RuntimeInstantV1(',idFrom);
  assert.ok(from>0&&to>from&&idFrom>0&&idTo>idFrom);
  // Reviewed helpers are relocated across two existing partial compile units.
  // The Host now calls only the existing bounded explicit read-only inventory;
  // the original 32KiB source admission limit still applies.
  for(const nativeSource of [host,job,identity])assert.ok(Buffer.byteLength(nativeSource,'utf8')<=32768);
  const otherNative=['SovereignCoreJobCustodyV1.cs','SovereignFixedRuntimeAuthorityV1.cs','SovereignFixedRuntimeSourceV1.cs']
    .map(file=>readFileSync(fileURLToPath(new URL('./windows/'+file,import.meta.url)),'utf8')).join('\n');
  const c=identity.slice(idFrom,idTo)+job.slice(from,to), otherUnits=job.slice(0,from)+job.slice(to)+identity.slice(0,idFrom)+identity.slice(idTo)+otherNative;
  assert.match(c,/static string CoreOrphanFixedLockPathV1\(FixedRuntimeIdentityPinsV1 installed\)[^]*RuntimeSourceRootV1[^]*AppData\\Local\\Stephanos\\stephanos-core-daemon\.lock\.json/);
  assert.match(c,/principal.User.Value==installed.OperatorSid[^]*WindowsBuiltInRole\.Administrator[^]*ProfileList[^]*DoNotExpandEnvironmentNames/);
  assert.match(identity,/principal.User.Value!=pending.OperatorSid[^]*RUNTIME_NORMAL_OPERATOR_REQUIRED[^]*pins.OperatorSid=pending.OperatorSid/);
  assert.match(c,/ParseCoreOrphanLockRecordV1\(byte\[\] raw\)[^]*UTF8Encoding\(false,true\)[^]*\\A\\\{[^]*\\z/);
  assert.match(c,/links==1[^]*sizeLow<=4096/);
  assert.match(c,/RuntimePinParentsV1\(path,pins\)[^]*CreateFileW\(path,0x80000000u,1u,IntPtr.Zero,3,0x00200000,IntPtr.Zero\)/);
  assert.match(c,/Process32FirstW\(snapshot,ref row\)[^]*Marshal.GetLastWin32Error\(\)==18/);
  assert.match(c,/RuntimeOpenProcessV1\(0x101000,false,row.Key\)[^]*RuntimeProcessTimesV1[^]*WaitForSingleObject\(process,0\)==0x102/);
  assert.match(c,/before.ContainsKey\(record.Pid\)[^]*after.ContainsKey\(record.Pid\)[^]*CoreOrphanCensusStableV1\(before,after\)/);
  assert.match(c,/started<boot\|\|DateTime.FromFileTimeUtc\(first.creation\)<started/);
  assert.match(c,/CoreOrphanFileStableV1\(first,second\)[^]*RuntimeHashV1\(raw\)!=RuntimeHashV1\(again\)/);
  assert.match(c,/State="HOLD"/);
  for(const flag of ['NativeEvidenceAuthenticated','HistoricalOwnerBirthAuthenticated','CoreAbsentProven','ExclusiveNativeFileCustodyProven','LockRetirementAllowed','CoreStartAllowed','RecoveryAuthority'])
    assert.match(c,new RegExp(flag+'=false'));
  assert.doesNotMatch(c,/\b(File\.Write|File\.Delete|File\.Move|Directory\.CreateDirectory|TerminateJobObject|CreateProcessW|SetFileInformationByHandle|WriteFile|RuntimePinFixedExecutableV1)\s*\(/);
  // Keep the original no-dispatch assertion everywhere except the single
  // newly reviewed explicit read-only inventory seam. Exact order matters:
  // old EOF returns before the call; marker, protected pins and custody bind it.
  const assertSingleDefinition=source=>assert.equal(
    [...source.matchAll(/ObserveCoreOrphanInputsFromInstalledIdentityV1\s*\(/g)].length,1);
  assertSingleDefinition(c);
  assert.throws(()=>assertSingleDefinition(c+'\nObserveCoreOrphanInputsFromInstalledIdentityV1(null);'));
  const assertReadOnlyRoute=source=>{
    const begin=source.indexOf('internal static int InspectFixedRuntimeHostV1()');
    const end=source.indexOf('internal static int RunFixedRuntimeHostV1()',begin);
    assert.ok(begin>0&&end>begin);
    const inspect=source.slice(begin,end);
    const rest=source.slice(0,begin)+source.slice(end)+otherUnits;
    assert.doesNotMatch(rest,/ObserveCoreOrphanInputsFromInstalledIdentityV1/);
    assert.equal([...inspect.matchAll(/ObserveCoreOrphanInputsFromInstalledIdentityV1\s*\(/g)].length,1);
    assert.match(inspect,/sourceProof=RuntimeReadLineV1\(3145728,10000\);\s*bool coreStatus=RuntimeCoreStatusInspectSuffixV1\(\);[^]*pins=OpenFixedRuntimeIdentityForSourceV1\(sourceProof\)[^]*custody=ReadRuntimeCustodyV1\(pins\)[^]*if\(!coreStatus\) \{[^]*Serialize\(inventory\)\);\s*return 0;\s*\}[^]*if\(!sameMachine\|\|!bootOrdered\)throw[^]*inspectClock.ElapsedMilliseconds<5500\s*\?ObserveCoreOrphanInputsFromInstalledIdentityV1\(pins\)\s*:new CoreOrphanNativeObservationV1\(\)/);
    assert.match(inspect,/RuntimeActivationGranted=false,MutationAttempted=false/);
    assert.match(inspect,/observation.NativeEvidenceAuthenticated,observation.HistoricalOwnerBirthAuthenticated,[^]*observation.CoreAbsentProven,observation.ExclusiveNativeFileCustodyProven,[^]*observation.LockRetirementAllowed,observation.CoreStartAllowed,observation.RecoveryAuthority/);
    assert.doesNotMatch(inspect,/\b(File\.Write|File\.Delete|File\.Move|Directory\.CreateDirectory|TerminateJobObject|CreateProcessW|CreateJobObjectW|SetInformationJobObject|SetFileInformationByHandle|WriteFile|RuntimeMaintenanceOperationV1|RunRuntimeStageV1)\s*\(/);
  };
  assertReadOnlyRoute(host);
  // The same actual guard rejects scope drift, bypassing old EOF, losing
  // source/custody/time fences, and moving observation into execution.
  for(const changed of [
    host.replace('if(!coreStatus) {','if(coreStatus) {'),
    host.replace('bool coreStatus=RuntimeCoreStatusInspectSuffixV1();','bool coreStatus=true;'),
    host.replace('if(!sameMachine||!bootOrdered)throw','if(false)throw'),
    host.replace('inspectClock.ElapsedMilliseconds<5500','inspectClock.ElapsedMilliseconds<15000'),
    host.replace('internal static int RunFixedRuntimeHostV1() {','internal static int RunFixedRuntimeHostV1() { ObserveCoreOrphanInputsFromInstalledIdentityV1(null);'),
    host.replace('?ObserveCoreOrphanInputsFromInstalledIdentityV1(pins)','?ObserveCoreOrphanInputsFromInstalledIdentityV1(pins); ObserveCoreOrphanInputsFromInstalledIdentityV1(pins)'),
    host.replaceAll('RuntimeActivationGranted=false,MutationAttempted=false','RuntimeActivationGranted=true,MutationAttempted=false')
  ]) {
    assert.notEqual(changed,host);
    assert.throws(()=>assertReadOnlyRoute(changed));
  }
});
test('Windows same-boot orphan source prerequisites refuse opaque malformed and unstable observations without live calls',{skip:process.platform!=='win32'},()=>{
  const script=String.raw`$ErrorActionPreference='Stop'
$root=(Get-Location).Path
$names=@('SovereignCoreJobCustodyV1.cs','SovereignFixedRuntimeJobV1.cs','SovereignFixedRuntimeIdentityV1.cs','SovereignFixedRuntimeAuthorityV1.cs','SovereignFixedRuntimeHostV1.cs','SovereignFixedRuntimeSourceV1.cs')
$src=($names|ForEach-Object{[IO.File]::ReadAllText((Join-Path $root ('scripts\windows\'+$_)))}) -join [Environment]::NewLine
$fixtureBridge=@'
public static class CoreOrphanNativeAncestorFixtureV1 {
 public static void Check(string path,bool expectedHeld) {
  var method=typeof(Stephanos.Sovereign.CoreJobCustodyV1).GetMethod("PinDirectoryChain",
   System.Reflection.BindingFlags.Static|System.Reflection.BindingFlags.NonPublic);
  if(method==null)throw new System.InvalidOperationException("FIXTURE_PIN_METHOD_MISSING");
  var pins=new System.Collections.Generic.List<Microsoft.Win32.SafeHandles.SafeFileHandle>();
  try {
   bool held=false;
   try{method.Invoke(null,new object[]{path,pins});}
   catch(System.Reflection.TargetInvocationException e){
    if(!(e.InnerException is System.IO.IOException)||e.InnerException.Message!="CORE_DIRECTORY_CUSTODY_UNAVAILABLE")throw;
    held=true;
   }
   if(expectedHeld ? !held : held||pins.Count==0)
    throw new System.InvalidOperationException(expectedHeld?"ACTUAL_REPARSE_ANCESTOR_ACCEPTED":"ACTUAL_ANCESTOR_PINS_ABSENT");
  } finally{for(int i=pins.Count-1;i>=0;i--)pins[i].Dispose();}
 }
}
// Disposable same-process, uniquely named OS pipe used only as fixture stdin.
// The test owns both endpoints and writes only a fixed test marker or EOF.
public sealed class CoreOrphanPipeInputFixtureV1 : System.IO.TextReader {
 readonly System.IO.StreamReader reader;
 public readonly System.Threading.ManualResetEvent Completed=new System.Threading.ManualResetEvent(false);
 public readonly System.Threading.ManualResetEvent ReadStarted=new System.Threading.ManualResetEvent(false);
 CoreOrphanPipeInputFixtureV1(System.IO.Stream stream){reader=new System.IO.StreamReader(stream,new System.Text.UTF8Encoding(false,true));}
 public override int Read(){ReadStarted.Set();int value=reader.Read();if(value<0)Completed.Set();return value;}
 protected override void Dispose(bool disposing){if(disposing){reader.Dispose();Completed.Dispose();ReadStarted.Dispose();}base.Dispose(disposing);}
 public static void Check(string value,int delayMs,bool expected,bool expectTimeout) {
  string name="StephanosCoreSuffixFixture-"+System.Guid.NewGuid().ToString("N");
  var method=typeof(Stephanos.Sovereign.CoreJobCustodyV1).GetMethod("RuntimeCoreStatusInspectSuffixV1",
    System.Reflection.BindingFlags.Static|System.Reflection.BindingFlags.NonPublic);
  if(method==null)throw new System.InvalidOperationException("FIXTURE_SUFFIX_METHOD_MISSING");
  var old=System.Console.In;
  using(var server=new System.IO.Pipes.NamedPipeServerStream(name,System.IO.Pipes.PipeDirection.Out,1,
    System.IO.Pipes.PipeTransmissionMode.Byte,System.IO.Pipes.PipeOptions.Asynchronous))
  using(var client=new System.IO.Pipes.NamedPipeClientStream(".",name,System.IO.Pipes.PipeDirection.In,System.IO.Pipes.PipeOptions.Asynchronous)) {
   var pending=server.BeginWaitForConnection(null,null);
   client.Connect(1000);server.EndWaitForConnection(pending);
   using(var input=new CoreOrphanPipeInputFixtureV1(client)) {
    var write=System.Threading.Tasks.Task.Factory.StartNew(delegate {
      try{
       if(!input.ReadStarted.WaitOne(5000))throw new System.InvalidOperationException("OS_PIPE_SUFFIX_READ_NOT_STARTED");
       System.Threading.Thread.Sleep(delayMs);
       byte[] bytes=System.Text.Encoding.ASCII.GetBytes(value);server.Write(bytes,0,bytes.Length);server.Flush();
      }finally{server.Dispose();}
    },System.Threading.CancellationToken.None,System.Threading.Tasks.TaskCreationOptions.LongRunning,System.Threading.Tasks.TaskScheduler.Default);
    try {
     System.Console.SetIn(input);bool held=false,result=false;
     try{result=(bool)method.Invoke(null,null);}
     catch(System.Reflection.TargetInvocationException e){
      if(!(e.InnerException is System.InvalidOperationException)||e.InnerException.Message!="FIXED_RUNTIME_INSPECTION_UNPROVEN")throw;
      held=true;
     }
     if(expectTimeout?!held:held||result!=expected)throw new System.InvalidOperationException("OS_PIPE_SUFFIX_WRONG");
    } finally {
     // Never restore stdin or dispose the reader until the test-owned writer
     // has closed and the actual EOF read drained, including timeout.
     if(!write.Wait(5000)||!input.Completed.WaitOne(5000))
       throw new System.InvalidOperationException("OS_PIPE_SUFFIX_UNDRAINED");
     System.Console.SetIn(old);
    }
   }
  }
 }
}
'@
Add-Type -TypeDefinition ($src + [Environment]::NewLine + $fixtureBridge) -ReferencedAssemblies 'System.Web.Extensions','System.Core','System.Management'
$t=[Stephanos.Sovereign.CoreJobCustodyV1]
$flags=[Reflection.BindingFlags]'NonPublic,Static'
$parse=$t.GetMethod('ParseCoreOrphanLockRecordV1',$flags)
$valid='{"schemaVersion":"stephanos.core-daemon-lock.v1","pid":4102,"sourceHead":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","startedAtUtc":"2026-01-02T03:04:05.006Z"}'
function Parse([string]$s) { $params=[object[]]::new(1);$params[0]=[Text.Encoding]::UTF8.GetBytes($s);return $parse.Invoke($null,$params) }
if($null -eq (Parse $valid)){throw 'EXACT_LOCK_REFUSED'}
foreach($bad in @(
 ($valid.Replace('"pid":4102','"pid":0'))
 ($valid.Replace('"pid":4102','"pid":4294967296'))
 ($valid.Replace('"pid":4102','"pid":4,"pid":4102'))
 ($valid.Replace('T03:','T99:'))
 ($valid+' ')
 ($valid.Replace('"pid":4102','"pid":"4102"'))
 ($valid.Replace('stephanos.core-daemon-lock.v1','other.schema'))
 ($valid.Replace('2026-01-02','2026-02-31'))
)){
 if($null -ne (Parse $bad)){throw 'MALFORMED_LOCK_ACCEPTED'}
}
$shape=$t.GetMethod('CoreOrphanFileShapeV1',$flags)
function Shape([uint32]$a,[uint32]$links,[uint32]$hi,[uint32]$lo,[uint32]$vol,[uint32]$idxHi,[uint32]$idxLo) {
 return [bool]$shape.Invoke($null,[object[]]@($a,$links,$hi,$lo,$vol,$idxHi,$idxLo))
}
if(-not (Shape 32 1 0 156 123 0 45)){throw 'SINGLE_FILE_SHAPE_REFUSED'}
if((Shape 32 2 0 156 123 0 45) -or (Shape 1024 1 0 156 123 0 45) -or (Shape 16 1 0 156 123 0 45) -or (Shape 32 1 0 4097 123 0 45) -or (Shape 32 1 0 156 123 0 0) -or (Shape 32 1 0 156 0 0 45)){throw 'UNSAFE_FILE_SHAPE_ACCEPTED'}
$image=$t.GetMethod('CoreOrphanImageBirthShapeV1',$flags)
function Image([string]$name,[string]$path,[long]$birth,[long]$boot,[long]$capture){
 return [bool]$image.Invoke($null,[object[]]@($name,$path,$birth,$boot,$capture))
}
$fixed='C:\Program Files\nodejs\node.exe'
if(-not (Image 'node.exe' $fixed 20 10 40)){throw 'FIXED_IMAGE_SHAPE_REFUSED'}
if((Image 'node.exe' 'C:\Temp\node.exe' 20 10 40) -or (Image 'node.exe' $fixed 9 10 40) -or (Image 'node.exe' $fixed 41 10 40) -or (Image 'other.exe' $fixed 20 10 40) -or (Image 'node.exe' $fixed 0 10 40)){throw 'OPAQUE_OR_RACED_IMAGE_ACCEPTED'}
$same=$t.GetMethod('CoreOrphanCensusStableV1',$flags)
$a=[Collections.Generic.Dictionary[uint32,string]]::new();$a.Add(1,'node.exe');$a.Add(2,'other.exe')
$b=[Collections.Generic.Dictionary[uint32,string]]::new();$b.Add(2,'other.exe');$b.Add(1,'node.exe')
if(-not $same.Invoke($null,[object[]]@($a,$b))){throw 'STABLE_CENSUS_REFUSED'}
$b[1]='renamed.exe';if($same.Invoke($null,[object[]]@($a,$b))){throw 'CHANGED_IMAGE_ACCEPTED'}
$b.Remove(1)|Out-Null;if($same.Invoke($null,[object[]]@($a,$b))){throw 'CHANGED_MEMBERSHIP_ACCEPTED'}
$nullObs=$t.GetMethod('ObserveCoreOrphanInputsFromInstalledIdentityV1',$flags).Invoke($null,[object[]]@(,$null))
foreach($f in @('NativeEvidenceAuthenticated','HistoricalOwnerBirthAuthenticated','CoreAbsentProven','ExclusiveNativeFileCustodyProven','LockRetirementAllowed','CoreStartAllowed','RecoveryAuthority')){
 if($nullObs.GetType().GetField($f,[Reflection.BindingFlags]'Instance,NonPublic').GetValue($nullObs)){throw 'AUTHORITY_MINTED'}
}
if($nullObs.GetType().GetField('Reason',[Reflection.BindingFlags]'Instance,NonPublic').GetValue($nullObs) -cne 'CORE_NATIVE_INSTALLED_IDENTITY_REQUIRED'){throw 'NULL_IDENTITY_DID_NOT_HOLD'}
# Actual isolated native file/ancestor handle witness. None of these paths is
# the canonical Core path; never invoke the installed-profile observer.
$create=$t.GetMethod('CreateFileW',$flags)
$read=$t.GetMethod('ReadCoreOrphanLockPinnedV1',$flags)
$stable=$t.GetMethod('CoreOrphanFileStableV1',$flags)
function OpenFixtureLock([string]$name,[uint32]$access,[uint32]$share,[uint32]$attributes){
 return $create.Invoke($null,[object[]]@($name,$access,$share,[IntPtr]::Zero,[uint32]3,$attributes,[IntPtr]::Zero))
}
function HasFixtureException($errorRecord,[type]$expectedType,[string]$message=''){
 $e=$errorRecord.Exception
 for($i=0;$null -ne $e -and $i -lt 8;$i++){
  if($expectedType.IsAssignableFrom($e.GetType()) -and ($message -eq '' -or $e.Message -eq $message)){return $true}
  $e=$e.InnerException
 }
 return $false
}
function ReadFixtureLock([IO.FileStream]$stream){
 $p=[object[]]::new(2);$p[0]=$stream
 $bytes=[byte[]]$read.Invoke($null,$p)
 return [pscustomobject]@{Bytes=$bytes;Info=$p[1]}
}
$fixtureRoot=Join-Path ([IO.Path]::GetTempPath()) ('StephanosCoreNativeEvidenceFixture-'+[Guid]::NewGuid().ToString('N'))
if([IO.Directory]::Exists($fixtureRoot)){throw 'TEMP_FIXTURE_COLLISION'}
[IO.Directory]::CreateDirectory($fixtureRoot)|Out-Null
$fixtureFile=Join-Path $fixtureRoot 'lock.json'
$fixtureAlias=Join-Path $fixtureRoot 'link.json'
$fixtureLeaf=[IO.Path]::Combine([string]$fixtureRoot,'leaf')
$fixtureJunction=[IO.Path]::Combine([string]$fixtureRoot,'junction')
try {
 [IO.File]::WriteAllBytes($fixtureFile,[Text.Encoding]::UTF8.GetBytes($valid))
 $h=OpenFixtureLock $fixtureFile 2147483648 1 2097152
 try {
  if($h.IsInvalid){throw 'ACTUAL_NATIVE_READ_PIN_FAILED'}
  $stream=[IO.FileStream]::new($h,[IO.FileAccess]::Read,4096,$false)
  try {
   $first=ReadFixtureLock $stream;$second=ReadFixtureLock $stream
   $expected=[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($valid))
   if([Convert]::ToBase64String($first.Bytes) -cne $expected -or [Convert]::ToBase64String($second.Bytes) -cne $expected -or
      -not $stable.Invoke($null,[object[]]@($first.Info,$second.Info))){throw 'ACTUAL_NATIVE_READ_IDENTITY_FAILED'}
   # Request a conflicting writer/DELETE handle only. Never write/delete.
   $writerDenied=$false;$writer=$null
   try{$writer=[IO.FileStream]::new($fixtureFile,[IO.FileMode]::Open,[IO.FileAccess]::Write,[IO.FileShare]::ReadWrite)}
   catch{if(-not (HasFixtureException $_ ([IO.IOException]))){throw};$writerDenied=$true}
   finally{if($null -ne $writer){$writer.Dispose()}}
   if(-not $writerDenied){throw 'PIN_DID_NOT_REFUSE_WRITER'}
   $deleteHandle=OpenFixtureLock $fixtureFile 65536 7 2097152
   try{if(-not $deleteHandle.IsInvalid){throw 'PIN_DID_NOT_REFUSE_DELETE_ACCESS'}}
   finally{$deleteHandle.Dispose()}
  } finally{$stream.Dispose()}
 } finally{$h.Dispose()}
 # Prove the earlier DELETE denial came from the held read share, not ACL.
 $deleteBaseline=OpenFixtureLock $fixtureFile 65536 7 2097152
 try{if($deleteBaseline.IsInvalid){throw 'UNPINNED_DELETE_ACCESS_BASELINE_REFUSED'}}
 finally{$deleteBaseline.Dispose()}
 $occupied=[IO.FileStream]::new($fixtureFile,[IO.FileMode]::Open,[IO.FileAccess]::Write,[IO.FileShare]::Read)
 try{
  $held=OpenFixtureLock $fixtureFile 2147483648 1 2097152
  try{if(-not $held.IsInvalid){throw 'OCCUPIED_WRITER_ACCEPTED'}}
  finally{$held.Dispose()}
 } finally{$occupied.Dispose()}
 New-Item -ItemType HardLink -Path $fixtureAlias -Target $fixtureFile|Out-Null
 $hard=OpenFixtureLock $fixtureFile 2147483648 1 2097152
 try{
  if($hard.IsInvalid){throw 'HARDLINK_NATIVE_HANDLE_UNAVAILABLE'}
  $hardStream=[IO.FileStream]::new($hard,[IO.FileAccess]::Read,4096,$false)
  try{
   $hardHeld=$false
   try{ReadFixtureLock $hardStream|Out-Null}catch{if(-not (HasFixtureException $_ ([ComponentModel.Win32Exception]))){throw};$hardHeld=$true}
   if(-not $hardHeld){throw 'ACTUAL_HARDLINK_ACCEPTED'}
  } finally{$hardStream.Dispose()}
 } finally{$hard.Dispose()}
 [IO.Directory]::CreateDirectory($fixtureLeaf)|Out-Null
 New-Item -ItemType Junction -Path $fixtureJunction -Target $fixtureLeaf|Out-Null
 [CoreOrphanNativeAncestorFixtureV1]::Check([string]$fixtureLeaf,$false)
 [CoreOrphanNativeAncestorFixtureV1]::Check([string]$fixtureJunction,$true)
 if([Convert]::ToBase64String([IO.File]::ReadAllBytes($fixtureFile)) -cne [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($valid))){throw 'FIXTURE_FILE_CHANGED'}
} finally {
 # Only exact test-created paths; no recursive removal or real Core action.
 if([IO.Directory]::Exists($fixtureJunction)){[IO.Directory]::Delete($fixtureJunction,$false)}
 if([IO.Directory]::Exists($fixtureLeaf)){[IO.Directory]::Delete($fixtureLeaf,$false)}
 if([IO.File]::Exists($fixtureAlias)){[IO.File]::Delete($fixtureAlias)}
 if([IO.File]::Exists($fixtureFile)){[IO.File]::Delete($fixtureFile)}
 if([IO.Directory]::Exists($fixtureRoot)){[IO.Directory]::Delete($fixtureRoot,$false)}
}
# Exact private suffix reader: legacy proof line already consumed, then EOF.
# All test inputs are in-memory StringReader; no installed helper or lock call.
$suffix=$t.GetMethod('RuntimeCoreStatusInspectSuffixV1',$flags)
$originalInput=[Console]::In
try {
 [Console]::SetIn([IO.StringReader]::new(''))
 if($suffix.Invoke($null,$null) -ne $false){throw 'LEGACY_EOF_CHANGED'}
 $mark='CORE_ORPHAN_OBSERVATION_V1'
 [Console]::SetIn([IO.StringReader]::new($mark+[char]10))
 if($suffix.Invoke($null,$null) -ne $true){throw 'EXACT_MARKER_REFUSED'}
 foreach($bad in @(('UNKNOWN'+[char]10),$mark,($mark+[char]13+[char]10),
   ($mark+[char]10+$mark+[char]10),($mark+[char]10+'x'),('x'*100))){
  [Console]::SetIn([IO.StringReader]::new([string]$bad))
  $held=$false
  try{$suffix.Invoke($null,$null)|Out-Null}catch{
   if(-not (HasFixtureException $_ ([InvalidOperationException]) 'FIXED_RUNTIME_INSPECTION_UNPROVEN')){throw};$held=$true
  }
  if(-not $held){throw 'INVALID_SUFFIX_ACCEPTED'}
 }
 # Actual disposable local OS pipe, including blocking EOF and timeout.
 [CoreOrphanPipeInputFixtureV1]::Check('',50,$false,$false)
 [CoreOrphanPipeInputFixtureV1]::Check($mark+[char]10,50,$true,$false)
 [CoreOrphanPipeInputFixtureV1]::Check('',1300,$false,$true)
} finally {[Console]::SetIn($originalInput)}
Write-Output 'CORE_NATIVE_ORPHAN_INPUT_FIXTURES_PASS'`;
  const output=execFileSync('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
    ['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-Command',script],
    {cwd:fileURLToPath(new URL('../',import.meta.url)),encoding:'utf8',windowsHide:true,timeout:30000,maxBuffer:65536});
  assert.match(output,/CORE_NATIVE_ORPHAN_INPUT_FIXTURES_PASS/);
});
