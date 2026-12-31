import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const action = readFileSync(new URL('../windows/battle-bridge-lifeboat-fixed-control-plane-actions-v1.ps1', import.meta.url), 'utf8');
const bank = readFileSync(new URL('../windows/run-battle-bridge-recovery-lifeboat-bank-v1.ps1', import.meta.url), 'utf8');
const slice = (start, end) => {
  const from = action.indexOf(start);
  const to = action.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from);
  return action.slice(from, to);
};
const owner = slice('function Test-CanonicalBackendCommandLine', 'function Test-RecentBackendWakeEvidence');
const backendProjection = bank.slice(bank.indexOf('function Get-BackendWakeObservation'),bank.indexOf('$startedAt = [DateTime]::UtcNow'));
const evidence = slice('function Test-RecentBackendWakeEvidence', 'function Test-BackendAutomaticWakeCoalescing');
const observe = slice('function Test-BackendAutomaticWakeCoalescing', 'function Invoke-FixedWake');
const wake = slice('function Invoke-FixedWake', 'function Invoke-RemoteAccessStackRecovery');

test('automatic bank alone supplies advisory coalescing switch', () => {
  assert.match(bank, /-File \$actionPath -Action RECOVER_REMOTE_ACCESS_STACK -AutomaticWakeCoalescing/);
  assert.match(wake, /\$AutomaticWakeCoalescing -and \$Action -ceq 'RECOVER_REMOTE_ACCESS_STACK' -and\s+\$TaskName -ceq \$backendTask/);
  assert.match(wake, /backendWakeCoalesced = \$true\s+listenerOwnershipVerified = \$true/);
  assert.equal((wake.match(/Start-ScheduledTask -TaskName \$TaskName/g) || []).length, 1);
  for (const blocker of ['CANONICAL_TASK_MISSING','CANONICAL_TASK_ACTION_IDENTITY_INVALID','CANONICAL_TASK_AUTHORITY_IDENTITY_INVALID']) {
    assert.ok(wake.indexOf(blocker) < wake.indexOf('Test-BackendAutomaticWakeCoalescing $before'));
  }
});

test('bounded optional lookup keeps existing authority checks and uses only fixed listener and exact PID WMI; no process-start operation', () => {
  assert.match(evidence, /TotalSeconds -gt 45/);
  assert.match(evidence, /lastTaskResult -ne 0/);
  assert.match(evidence, /proofUtc -lt \$runUtc/);
  assert.match(observe, /http:\/\/127\.0\.0\.1:8787\/api\/health' -UseBasicParsing -TimeoutSec 2 -MaximumRedirection 0/);
  assert.match(observe, /Get-TaskSnapshot -TaskName \$backendTask/);
  assert.match(observe, /receiptPath 16384\) -cne \$receiptText/);
  assert.match(action, /refs\\heads\\main/);
  assert.match(action, /refs\\remotes\\origin\\main/);
  assert.match(owner, /Get-NetTCPConnection -LocalPort 8787 -State Listen -ErrorAction Stop/);
  assert.match(owner, /Get-CimInstance Win32_Process -Filter "ProcessId = \$ProcessId" -ErrorAction Stop/);
  assert.equal((action.match(/Get-CimInstance/g) || []).length, 1);
  assert.equal((action.match(/Get-NetTCPConnection/g) || []).length, 1);
  assert.doesNotMatch(action, /Start-Process|git\.exe|Invoke-Expression/i);
  assert.match(observe, /Get-AutoWakeProcessIdentity[\s\S]+Invoke-WebRequest[\s\S]+Get-AutoWakeProcessIdentity/);
  assert.match(bank, /backendWakeOutcome = \$backendWakeObservation.outcome/);
  assert.match(bank, /backendStartRequested = \$backendWakeObservation.startRequested/);
  assert.match(bank, /backendWakeCoalesced = \$backendWakeObservation.backendWakeCoalesced/);
  assert.match(action, /checkoutIndependentExecutor = \$true/);
});

const windowsOnly = { skip: process.platform !== 'win32' };
function runPowerShell(source) {
  const result = spawnSync('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
    ['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(source,'utf16le').toString('base64')],
    { encoding:'utf8', timeout:20000, windowsHide:true });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  return JSON.parse(result.stdout.trim());
}

test('native PowerShell receipt predicate refuses every stale, wrong, missing or unhealthy input', windowsOnly, () => {
  const fixture = [
    "$ErrorActionPreference='Stop';Set-StrictMode -Version Latest",
    evidence,
    "$now=[datetimeoffset]::Parse('2026-12-30T15:57:37Z');$head='a'*40",
    "function New-Fixture { @{Task=[pscustomobject]@{taskName='Stephanos Battle Bridge Backend';present=$true;actionIdentityValid=$true;authorityIdentityValid=$true;state='Ready';lastTaskResult=0;lastRunTimeUtc='2026-12-30T15:57:09Z'};Receipt=[pscustomobject]@{schemaVersion='stephanos.backend-runtime.v1';taskName='Stephanos Battle Bridge Backend';branch='main';headSha=$head;healthUrl='loopback-backend-health';exactHeadProofOk=$true;sourceWorktreeClean=$true;arbitraryShellAllowed=$false;sourceMutationAllowed=$false;pid=1234;processStartTimeUtc='2026-12-30T15:39:36Z';timestampUtc='2026-12-30T15:57:12Z'};Process=[pscustomobject]@{pid=1234;creationUtc='2026-12-30T15:39:36Z';executable='C:\\Program Files\\nodejs\\node.exe';listenerOwnershipVerified=$true};Health=[pscustomobject]@{httpStatus=200;ok=$true;service='stephanos-server';schemaVersion='stephanos.backend-health.v1';backendIdentity=[pscustomobject]@{schemaVersion='stephanos.backend-runtime-identity.v1';runtimeId='stephanos-battle-bridge-backend';sourceHead=$head}}} }",
    "$cases=@(",
    "@{id='healthy';change={param($f)}},",
    "@{id='stale';change={param($f)$f.Task.lastRunTimeUtc='2026-12-30T15:56:51Z';$f.Receipt.timestampUtc='2026-12-30T15:56:52Z'}},",
    "@{id='future';change={param($f)$f.Receipt.timestampUtc='2026-12-30T15:57:38Z'}},",
    "@{id='receipt-older-run';change={param($f)$f.Receipt.timestampUtc='2026-12-30T15:57:08Z'}},",
    "@{id='failed-starter';change={param($f)$f.Task.lastTaskResult=1}},",
    "@{id='unverified-task';change={param($f)$f.Task.actionIdentityValid=$false}},",
    "@{id='wrong-authority';change={param($f)$f.Task.authorityIdentityValid=$false}},",
    "@{id='wrong-head';change={param($f)$f.Receipt.headSha='b'*40}},",
    "@{id='wrong-health-head';change={param($f)$f.Health.backendIdentity.sourceHead='b'*40}},",
    "@{id='wrong-branch';change={param($f)$f.Receipt.branch='feature'}},",
    "@{id='wrong-runtime';change={param($f)$f.Health.backendIdentity.runtimeId='foreign'}},",
    "@{id='listener-unproven';change={param($f)$f.Process.listenerOwnershipVerified=$false}},",
    "@{id='wrong-pid';change={param($f)$f.Process.pid=1235}},",
    "@{id='reused-pid';change={param($f)$f.Process.creationUtc='2026-12-30T15:57:29Z'}},",
    "@{id='wrong-executable';change={param($f)$f.Process.executable='C:\\Other\\node.exe'}},",
    "@{id='unhealthy';change={param($f)$f.Health.ok=$false}},",
    "@{id='non-200';change={param($f)$f.Health.httpStatus=503}},",
    "@{id='no-receipt';change={param($f)$f.Receipt=$null}},",
    "@{id='unproven-ownership';change={param($f)$f.Receipt.exactHeadProofOk=$false}},",
    "@{id='source-dirty';change={param($f)$f.Receipt.sourceWorktreeClean=$false}}",
    ")",
    "$rows=@(foreach($c in $cases){$f=New-Fixture;& $c.change $f;$ok=Test-RecentBackendWakeEvidence $f.Task $f.Receipt $f.Process $f.Health $head $now;[pscustomobject]@{id=$c.id;ok=$ok}});ConvertTo-Json -InputObject $rows -Compress"
  ].join('\n');
  const rows = runPowerShell(fixture);
  assert.equal(rows.length, 20);
  for (const row of rows) assert.equal(row.ok, row.id === 'healthy', row.id);
});

test('native PowerShell actual fixed-wake branch skips only opted-in healthy automatic backend; manual and other tasks wake', windowsOnly, () => {
  const fixture = [
    "$ErrorActionPreference='Stop';Set-StrictMode -Version Latest",
    wake,
    "$backendTask='Stephanos Battle Bridge Backend';$Action='RECOVER_REMOTE_ACCESS_STACK';$script:starts=0;$script:proof=$true",
    "function Get-TaskSnapshot($TaskName) {[pscustomobject]@{taskName=$TaskName;present=$true;actionIdentityValid=$true;authorityIdentityValid=$true;state='Ready';lastRunTimeUtc='2026-12-30T15:57:09Z';lastTaskResult=0}}",
    "function Test-BackendAutomaticWakeCoalescing($Before){return $script:proof}",
    "function Start-ScheduledTask($TaskName){$script:starts++}",
    "function Start-Sleep($Milliseconds){}",
    "$AutomaticWakeCoalescing=$true;$a=Invoke-FixedWake $backendTask;$script:proof=$false;$b=Invoke-FixedWake $backendTask;$script:proof=$true;$AutomaticWakeCoalescing=$false;$c=Invoke-FixedWake $backendTask;$AutomaticWakeCoalescing=$true;$d=Invoke-FixedWake 'Stephanos Battle Bridge Recovery Mesh';$Action='WAKE_CANONICAL_MAILBOX';$e=Invoke-FixedWake $backendTask",
    "[pscustomobject]@{AutoHealthy=$a.startRequested;AutoUnproven=$b.startRequested;Manual=$c.startRequested;Other=$d.startRequested;OtherAction=$e.startRequested;Starts=$script:starts;Coalesced=$a.backendWakeCoalesced;ListenerClaim=$a.listenerOwnershipVerified}|ConvertTo-Json -Compress"
  ].join('\n');
  assert.deepEqual(runPowerShell(fixture), {AutoHealthy:false,AutoUnproven:true,Manual:true,Other:true,OtherAction:true,Starts:4,Coalesced:true,ListenerClaim:true});
});


test('actual fixed listener owner observation rejects foreign, ambiguous or changed process identity before coalescing', windowsOnly, () => {
  const fixture = [
    "$ErrorActionPreference='Stop';Set-StrictMode -Version Latest",
    owner,
    "$script:mode='healthy';$script:queries=0;$node='C:\\Program Files\\nodejs\\node.exe';$bootstrap=\"import('data:text/javascript;base64,'+process.env.STEPHANOS_BACKEND_BOOTSTRAP_BASE64)\"",
    "function Get-NetTCPConnection {param($LocalPort,$State,$ErrorAction) if($LocalPort -ne 8787 -or $State -cne 'Listen'){throw 'WRONG_PORT'};if($script:mode -eq 'denied'){throw 'DENIED'};if($script:mode -eq 'missing'){return};if($script:mode -eq 'foreign'){[pscustomobject]@{OwningProcess=99};return};[pscustomobject]@{OwningProcess=1234};if($script:mode -eq 'ambiguous'){[pscustomobject]@{OwningProcess=99}}}",
    "function Get-CimInstance {param($ClassName,$Filter,$ErrorAction) $script:queries++;if($ClassName -cne 'Win32_Process' -or $Filter -cne 'ProcessId = 1234'){throw 'BROAD_QUERY'};if($script:mode -eq 'missing-process'){return};$cmd= ('\"{0}\" --input-type=module --eval \"{1}\"' -f $node,$bootstrap);if($script:mode -eq 'wrong-command'){$cmd+=' extra'};$id=if($script:mode -eq 'wrong-process'){99}else{1234};$exe=if($script:mode -eq 'wrong-exe'){'C:\\Other\\node.exe'}else{$node};[pscustomobject]@{ProcessId=$id;ExecutablePath=$exe;CommandLine=$cmd;CreationDate=[datetimeoffset]::Parse('2026-12-30T15:39:36Z')}}",
    "$rows=@(foreach($mode in @('healthy','denied','missing','foreign','ambiguous','missing-process','wrong-command','wrong-process','wrong-exe')){$script:mode=$mode;$script:queries=0;$result=$null;try{$result=Get-AutoWakeProcessIdentity 1234}catch{};[pscustomobject]@{id=$mode;ok=($null -ne $result);queries=$script:queries}});ConvertTo-Json -InputObject $rows -Compress"
  ].join('\n');
  const rows=runPowerShell(fixture);
  assert.equal(rows.length,9);
  for(const row of rows){
    assert.equal(row.ok,row.id==='healthy',row.id);
    assert.equal(row.queries,['denied','missing','foreign','ambiguous'].includes(row.id)?0:1,row.id);
  }
});

test('actual bank projection retains only valid backend-specific outcomes, refuses malformed evidence', windowsOnly,()=>{
  const fixture=[
    "$ErrorActionPreference='Stop';Set-StrictMode -Version Latest",
    backendProjection,
    "function New-Reply { param($Row) $any=if($Row.startRequested -is [bool]){$Row.startRequested}else{$false};[pscustomobject]@{schemaVersion='stephanos.openclaw-battle-bridge-recovery-executor.v1';provider='openclaw-standalone';action='RECOVER_REMOTE_ACCESS_STACK';ok=$true;startRequested=$any;finalVerdict='BATTLE_BRIDGE_REMOTE_ACCESS_RECOVERY_DISPATCHED';remoteAccessStack=[pscustomobject]@{recovery=[pscustomobject]@{ok=$true;startRequested=$any;components=[pscustomobject]@{backend=$Row}}}}}",
    "$rows=@(foreach($row in @([pscustomobject]@{ok=$true;startRequested=$false;backendWakeCoalesced=$true;listenerOwnershipVerified=$true},[pscustomobject]@{ok=$true;startRequested=$true},[pscustomobject]@{ok=$true;startRequested=$false},[pscustomobject]@{ok=$false;startRequested=$false},[pscustomobject]@{ok=$true;startRequested=$true;backendWakeCoalesced=$true;listenerOwnershipVerified=$true},[pscustomobject]@{ok=$true;startRequested=$false;backendWakeCoalesced=$true;listenerOwnershipVerified=$false},[pscustomobject]@{ok=$true;startRequested='false'},[pscustomobject]@{ok=$true;startRequested=$false;backendWakeCoalesced=$true})) { Get-BackendWakeObservation (New-Reply $row) 0 });$rows += Get-BackendWakeObservation $null -1;$blocked=New-Reply ([pscustomobject]@{ok=$true;startRequested=$true});$blocked.ok=$false;$blocked.remoteAccessStack.recovery.ok=$false;$blocked.finalVerdict='OPENCLAW_BATTLE_BRIDGE_RECOVERY_BLOCKED';$rows += Get-BackendWakeObservation $blocked 1;$rows += Get-BackendWakeObservation $blocked 0;$bad=New-Reply ([pscustomobject]@{ok=$true;startRequested=$true});$bad.startRequested=$false;$rows += Get-BackendWakeObservation $bad 0;$bad.remoteAccessStack.recovery.startRequested=$false;$rows += Get-BackendWakeObservation $bad 0;$bad=New-Reply ([pscustomobject]@{ok=$true;startRequested=$false});$bad.remoteAccessStack.recovery.ok=$false;$rows += Get-BackendWakeObservation $bad 0;$bad.remoteAccessStack.recovery.ok='true';$rows += Get-BackendWakeObservation $bad 0;$bad=New-Reply ([pscustomobject]@{ok=$true;startRequested=$false});$bad.startRequested='false';$rows += Get-BackendWakeObservation $bad 0;$good=New-Reply ([pscustomobject]@{ok=$true;startRequested=$false;backendWakeCoalesced=$true;listenerOwnershipVerified=$true});$good.startRequested=$true;$good.remoteAccessStack.recovery.startRequested=$true;$rows += Get-BackendWakeObservation $good 0;ConvertTo-Json -InputObject $rows -Compress"
  ].join('\n');
  const rows=runPowerShell(fixture);
  assert.deepEqual(rows.map(x=>x.outcome),['COALESCED','START_REQUESTED','NO_START_REQUESTED','WAKE_BLOCKED',...Array(5).fill('UNOBSERVED'),'START_REQUESTED','UNOBSERVED',...Array(5).fill('UNOBSERVED'),'COALESCED']);
  assert.deepEqual(rows[0],{outcome:'COALESCED',startRequested:false,backendWakeCoalesced:true,listenerOwnershipVerified:true});
  assert.deepEqual(rows[1],{outcome:'START_REQUESTED',startRequested:true,backendWakeCoalesced:false,listenerOwnershipVerified:false});
  for(const row of [...rows.slice(4,9),...rows.slice(10,16)])assert.deepEqual(row,{outcome:'UNOBSERVED',startRequested:null,backendWakeCoalesced:null,listenerOwnershipVerified:null});
});


test('actual complete automatic coalescence observation rechecks both owner samples, task, source, receipt and health', windowsOnly,()=>{
  const fixture=[
    "$ErrorActionPreference='Stop';Set-StrictMode -Version Latest",
    evidence, observe,
    "$env:USERPROFILE='C:\\InertFixtureOnly';$backendTask='Stephanos Battle Bridge Backend';$head='a'*40;$script:mode='healthy';$script:birth=[DateTimeOffset]::UtcNow.AddMinutes(-3).ToString('yyyy-MM-ddTHH:mm:ssZ')",
    "function New-Task { [pscustomobject]@{taskName=$backendTask;present=$true;actionIdentityValid=$true;authorityIdentityValid=$true;state='Ready';lastTaskResult=0;lastRunTimeUtc=$script:runUtc} }",
    "function Read-AutoWakeCurrentHead { $script:heads++;if($script:mode -eq 'changed-head' -and $script:heads -eq 2){return 'b'*40};return $head }",
    "function Read-AutoWakeBoundedFile($Path,$MaximumBytes) { $script:reads++;if($MaximumBytes -ne 16384 -or $Path -cne 'C:\\InertFixtureOnly\\Documents\\Stephanos-openclaw-workspace\\status\\stephanos-backend-runtime.json'){throw 'WRONG_FIXED_FILE'};$ret=$script:receipt;if($script:mode -eq 'changed-receipt' -and $script:reads -eq 2){$ret+=' '};return $ret }",
    "function Get-AutoWakeProcessIdentity($ProcessId) { $script:owners++;if($ProcessId -ne 1234){throw 'WRONG_PID'};if($script:mode -eq 'first-owner-missing' -or ($script:mode -eq 'owner-missing' -and $script:owners -eq 2)){return $null};$id=1234;$birth=$script:birth;$exe='C:\\Program Files\\nodejs\\node.exe';if($script:owners -eq 2){if($script:mode -eq 'owner-pid'){$id=1235};if($script:mode -eq 'owner-birth'){$birth=[DateTimeOffset]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ')};if($script:mode -eq 'owner-exe'){$exe='C:\\Other\\node.exe'}};[pscustomobject]@{pid=$id;creationUtc=$birth;executable=$exe;listenerOwnershipVerified=$true} }",
    "function Invoke-WebRequest {param($Uri,[switch]$UseBasicParsing,$TimeoutSec,$MaximumRedirection,$ErrorAction) $script:http++;if($Uri -cne 'http://127.0.0.1:8787/api/health' -or -not $UseBasicParsing -or $TimeoutSec -ne 2 -or $MaximumRedirection -ne 0){throw 'UNBOUNDED_HTTP'};if($script:mode -eq 'health-denied' -or $script:mode -eq 'health-timeout'){throw 'FIXTURE_HTTP_FAILURE'};$body=[pscustomobject]@{ok=$true;service='stephanos-server';schemaVersion='stephanos.backend-health.v1';backendIdentity=[pscustomobject]@{schemaVersion='stephanos.backend-runtime-identity.v1';runtimeId='stephanos-battle-bridge-backend';sourceHead=$head}};if($script:mode -eq 'health-wrong-head'){$body.backendIdentity.sourceHead='b'*40};$content=$body|ConvertTo-Json -Depth 5 -Compress;if($script:mode -eq 'health-malformed'){$content='?'};if($script:mode -eq 'health-oversized'){$content='x'*65537};[pscustomobject]@{StatusCode=200;Content=$content} }",
    "function Get-TaskSnapshot($TaskName) { $script:tasks++;if($TaskName -cne $backendTask){throw 'WRONG_TASK'};$after=New-Task;if($script:mode -eq 'changed-task'){$after.lastRunTimeUtc=[DateTimeOffset]::UtcNow.ToString('o')};return $after }",
    "$rows=@(foreach($mode in @('healthy','stale','first-owner-missing','owner-missing','owner-pid','owner-birth','owner-exe','changed-task','changed-head','changed-receipt','health-denied','health-timeout','health-malformed','health-oversized','health-wrong-head')){$script:mode=$mode;$script:heads=0;$script:reads=0;$script:owners=0;$script:http=0;$script:tasks=0;$script:runUtc=[DateTimeOffset]::UtcNow.AddSeconds(-3).ToString('o');$proof=[DateTimeOffset]::UtcNow.AddSeconds(-2).ToString('o');$script:receipt=([pscustomobject]@{schemaVersion='stephanos.backend-runtime.v1';taskName=$backendTask;branch='main';headSha=$head;healthUrl='loopback-backend-health';exactHeadProofOk=$true;sourceWorktreeClean=$true;arbitraryShellAllowed=$false;sourceMutationAllowed=$false;pid=1234;processStartTimeUtc=$script:birth;timestampUtc=$proof}|ConvertTo-Json -Compress);$before=New-Task;if($mode -eq 'stale'){$before.lastRunTimeUtc=[DateTimeOffset]::UtcNow.AddSeconds(-46).ToString('o')};$ok=Test-BackendAutomaticWakeCoalescing $before;[pscustomobject]@{id=$mode;ok=$ok;heads=$script:heads;reads=$script:reads;owners=$script:owners;http=$script:http;tasks=$script:tasks}});ConvertTo-Json -InputObject $rows -Compress"
  ].join('\n');
  const rows=runPowerShell(fixture);
  assert.equal(rows.length,15);
  for(const row of rows)assert.equal(row.ok,row.id==='healthy',row.id);
  assert.deepEqual(rows[0],{id:'healthy',ok:true,heads:2,reads:2,owners:2,http:1,tasks:1});
  assert.deepEqual(rows[1],{id:'stale',ok:false,heads:0,reads:0,owners:0,http:0,tasks:0});
  assert.equal(rows[2].http,0);
  for(const row of rows.slice(3,7))assert.equal(row.owners,2,row.id);
  for(const row of rows.slice(7,10))assert.equal(row.owners,1,row.id);
  for(const row of rows.slice(10,14))assert.equal(row.owners,1,row.id);
  assert.equal(rows[14].owners,2);
});

test('actual automatic bank runner preserves aggregate start for validated blocked partial recovery', windowsOnly,()=>{
  const start=bank.indexOf("$autoHealVerdict = if ($SelfTestOnly)");
  const end=bank.indexOf('$claimVerdict =',start);
  assert.ok(start>=0&&end>start);
  const autoHealBlock=bank.slice(start,end);
  const fixture=[
    "$ErrorActionPreference='Stop';Set-StrictMode -Version Latest",
    backendProjection,
    "$SelfTestOnly=$false;$ok=$true;$powershellExe='Invoke-InertBankAction';$actionPath='fixture-action';$claimConsumerPath='fixture-claim';$versionPath='fixture-version';$manifestPath='fixture-manifest';$runnerHash='runner';$actionHash='action';$claimConsumerHash='claim';$version='v1';$expectedManifest='manifest';$script:mode='partial';$script:invocations=0",
    "function Get-Sha256($Path){if($Path -ceq $actionPath){if($script:mode -ceq 'manifest-changed'){return 'changed'};return $actionHash};if($Path -ceq $claimConsumerPath){return $claimConsumerHash};return $runnerHash}",
    "function Get-Content {param($LiteralPath,[switch]$Raw) if(-not $Raw){throw 'UNBOUNDED_FIXTURE_READ'};if($LiteralPath -ceq $versionPath){return $version};if($LiteralPath -ceq $manifestPath){return $expectedManifest};throw 'UNEXPECTED_FIXTURE_PATH'}",
    "function Invoke-InertBankAction {param([switch]$NoProfile,[switch]$NonInteractive,$ExecutionPolicy,$File,$Action,[switch]$AutomaticWakeCoalescing) $script:invocations++;if(-not $NoProfile -or -not $NonInteractive -or $ExecutionPolicy -cne 'Bypass' -or $File -cne $actionPath -or $Action -cne 'RECOVER_REMOTE_ACCESS_STACK' -or -not $AutomaticWakeCoalescing){throw 'UNEXPECTED_FIXED_ACTION'};$global:LASTEXITCODE=if($script:mode -ceq 'success'){0}else{1};$success=$script:mode -ceq 'success';$aggregate=$script:mode -cne 'blocked-none';$row=[pscustomobject]@{ok=$true;startRequested=($script:mode -cne 'blocked-none' -and $script:mode -cne 'blocked-other')};if($script:mode -ceq 'blocked-other'){$row|Add-Member -NotePropertyName backendWakeCoalesced -NotePropertyValue $true;$row|Add-Member -NotePropertyName listenerOwnershipVerified -NotePropertyValue $true};$recovery=[pscustomobject]@{ok=$success;startRequested=$aggregate;components=[pscustomobject]@{backend=$row}};$reply=[pscustomobject]@{schemaVersion='stephanos.openclaw-battle-bridge-recovery-executor.v1';provider='openclaw-standalone';action='RECOVER_REMOTE_ACCESS_STACK';ok=$success;startRequested=$aggregate;finalVerdict=if($success){'BATTLE_BRIDGE_REMOTE_ACCESS_RECOVERY_DISPATCHED'}else{'OPENCLAW_BATTLE_BRIDGE_RECOVERY_BLOCKED'};blocker='FIXTURE_PARTIAL';remoteAccessStack=[pscustomobject]@{recovery=$recovery}};if($script:mode -ceq 'malformed'){$reply.startRequested='true'};$reply|ConvertTo-Json -Depth 8 -Compress}",
    "$rows=@(foreach($mode in @('partial','blocked-none','blocked-other','malformed','manifest-changed','success')){$script:mode=$mode;$script:invocations=0",
    autoHealBlock,
    "[pscustomobject]@{mode=$mode;aggregate=$autoHealStartRequested;backend=$backendWakeObservation.startRequested;outcome=$backendWakeObservation.outcome;verdict=$autoHealVerdict;calls=$script:invocations}});ConvertTo-Json -InputObject $rows -Compress"
  ].join('\n');
  const rows=runPowerShell(fixture);
  assert.deepEqual(rows.map(r=>[r.mode,r.aggregate,r.backend,r.outcome,r.verdict,r.calls]),[
    ['partial',true,true,'START_REQUESTED','REMOTE_ACCESS_AUTO_HEAL_BLOCKED',1],
    ['blocked-none',false,false,'NO_START_REQUESTED','REMOTE_ACCESS_AUTO_HEAL_BLOCKED',1],
    ['blocked-other',true,false,'COALESCED','REMOTE_ACCESS_AUTO_HEAL_BLOCKED',1],
    ['malformed',false,null,'UNOBSERVED','REMOTE_ACCESS_AUTO_HEAL_BLOCKED',1],
    ['manifest-changed',false,null,'UNOBSERVED','REMOTE_ACCESS_AUTO_HEAL_BLOCKED',1],
    ['success',true,true,'START_REQUESTED','BATTLE_BRIDGE_REMOTE_ACCESS_RECOVERY_DISPATCHED',1],
  ]);
});
