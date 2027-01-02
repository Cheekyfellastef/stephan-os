import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile, mkdtemp, mkdir, rm, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { projectVrGovernorExecutionPermissionsV1 } from '../shared/ai/ollamaLoadGovernor.mjs';

const governor = await readFile(new URL('./windows/run-vr-resource-governor.ps1', import.meta.url), 'utf8');
const caretaker = await readFile(new URL('./windows/run-sovereign-commander-hidden.ps1', import.meta.url), 'utf8');
const ps = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
const windows = process.platform === 'win32';
const loader = String.raw`$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$inputData=[Console]::In.ReadToEnd() | ConvertFrom-Json
foreach($source in $inputData.sources){
 $tokens=$null;$errors=$null
 $ast=[Management.Automation.Language.Parser]::ParseInput($source,[ref]$tokens,[ref]$errors)
 if($errors.Count){throw 'FIXTURE_SOURCE_PARSE_FAILED'}
 foreach($fn in $ast.FindAll({param($node) $node -is [Management.Automation.Language.FunctionDefinitionAst]},$false)){
  . ([ScriptBlock]::Create($fn.Extent.Text))
 }
}
$script:governorMutationOwner=[pscustomobject]@{acquired=$true;abandoned=$false}
. ([ScriptBlock]::Create($inputData.body))`;
function run(body, sources = [governor]) {
  if (sources.some(source => source.includes('function Invoke-VrResourceGovernorLifecycle {'))
      && !sources.some(source => source.includes('function New-GovernorMutationMutex {'))) sources = [governor, ...sources];
  const result = spawnSync(ps, ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand',
    Buffer.from(loader, 'utf16le').toString('base64')], {
    input: JSON.stringify({ sources, body }), encoding: 'utf8', shell: false,
    windowsHide: true, timeout: 20000, maxBuffer: 200000,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

// Genuine native positives must run under the real normal operator. Elevated
// hosted runners instead prove the typed refusal; fixtures never fake a token.
const nativeContext = windows ? run(String.raw`
  $identity=[Security.Principal.WindowsIdentity]::GetCurrent()
  try{[pscustomobject]@{normal=($identity.ImpersonationLevel -eq [Security.Principal.TokenImpersonationLevel]::None -and -not ([Security.Principal.WindowsPrincipal]::new($identity)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator) -and [IntPtr]::Size -eq 8 -and [Environment]::Is64BitProcess)}|ConvertTo-Json -Compress}finally{$identity.Dispose()}
`) : {normal:false};
const normalNativeSkip = !windows ? 'Windows required' : nativeContext.normal ? false : 'GOVERNOR_NATIVE_CONTEXT_UNPROVEN: genuine normal-token fixture is not applicable';

test('caretaker owner identity accepts only terminal ASCII launch separators', {skip:!windows},()=>{
  const result=run(String.raw`
    $powershellExecutable='C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe'
    $vrGovernorScript='C:\fixture\run-vr-resource-governor.ps1'
    $tail='-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "'+$vrGovernorScript+'" -Action Watch'
    $quoted='"'+$powershellExecutable+'" '+$tail
    $bare=$powershellExecutable+' '+$tail
    $results=@()
    foreach($prefix in @($quoted,$bare)){
      foreach($suffix in @('', ' ', '   ', ([string][char]9), (' '+[char]9+'  '))){
        $process=[pscustomobject]@{ProcessId=42;ExecutablePath=$powershellExecutable;CommandLine=$prefix+$suffix;CreationDate=[DateTime]::UtcNow.AddSeconds(-1)}
        $results+=,[pscustomobject]@{kind='valid';accepted=(Test-VrResourceGovernorProcessIdentity $process)}
      }
    }
    $invalid=@(($quoted+' extra'),($quoted+' ""'),($quoted+'" "'),($quoted+[char]13),($quoted+[char]10),($quoted+[char]0),($quoted+[char]0xA0),
      (' '+$quoted),$quoted.Replace('-Action Watch','-Action Reconcile'),$quoted.Replace($vrGovernorScript,'C:\other\run-vr-resource-governor.ps1'),
      $quoted.Replace('-File','-Command'),$quoted.Replace('Watch','Watch.exe'))
    foreach($command in $invalid){
      $process=[pscustomobject]@{ProcessId=42;ExecutablePath=$powershellExecutable;CommandLine=$command;CreationDate=[DateTime]::UtcNow.AddSeconds(-1)}
      $results+=,[pscustomobject]@{kind='invalid';accepted=(Test-VrResourceGovernorProcessIdentity $process)}
    }
    foreach($field in @('pid','executable','birth')){
      $process=[pscustomobject]@{ProcessId=42;ExecutablePath=$powershellExecutable;CommandLine=$quoted+' ';CreationDate=[DateTime]::UtcNow.AddSeconds(-1)}
      if($field -ceq 'pid'){$process.ProcessId=0}
      if($field -ceq 'executable'){$process.ExecutablePath='C:\other\powershell.exe'}
      if($field -ceq 'birth'){$process.CreationDate=[DateTime]::UtcNow.AddMinutes(1)}
      $results+=,[pscustomobject]@{kind='invalid';accepted=(Test-VrResourceGovernorProcessIdentity $process)}
    }
    ConvertTo-Json -InputObject $results -Compress`,[caretaker]);
  assert.equal(result.length,25);
  for(const row of result)assert.equal(row.accepted,row.kind==='valid',JSON.stringify(row));
});

test('caretaker recognizes the actual Windows Start-Process Watch command', {skip:!windows},async t=>{
  const root=await mkdtemp(join(tmpdir(),'governor-owner-command-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const fixture=join(root,'run-vr-resource-governor.ps1');
  await writeFile(fixture,"param([string]$Action)\nif($Action -cne 'Watch'){exit 7}\nStart-Sleep -Seconds 3\n");
  const result=run(String.raw`
    $powershellExecutable='C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe'
    $vrGovernorScript='${fixture.replaceAll("'","''")}'
    $child=Start-Process -FilePath $powershellExecutable -ArgumentList @('-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',('"'+$vrGovernorScript+'"'),'-Action','Watch') -WindowStyle Hidden -PassThru
    try{
      $observed=Get-CimInstance Win32_Process -Filter ('ProcessId='+$child.Id) -ErrorAction Stop
      $accepted=Test-VrResourceGovernorProcessIdentity -Process $observed
      $terminalSeparator=[int][char]$observed.CommandLine[$observed.CommandLine.Length-1]
      if(-not $child.WaitForExit(8000)){throw 'FIXTURE_CHILD_TIMEOUT'}
      [pscustomobject]@{accepted=$accepted;terminalSeparator=$terminalSeparator;childExit=$child.ExitCode;pidBound=($observed.ProcessId -eq $child.Id)}|ConvertTo-Json -Compress
    }finally{
      if(-not $child.HasExited){$child.Kill();$child.WaitForExit()}
      $child.Dispose()
    }`,[caretaker]);
  assert.equal(result.pidBound,true);
  assert.equal(result.childExit,0);
  assert.ok([9,32].includes(result.terminalSeparator),'actual Start-Process serialization supplies the regression');
  assert.equal(result.accepted,true);
});

function launch(body, sources) {
  const child = spawn(ps, ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand',
    Buffer.from(loader, 'utf16le').toString('base64')], { shell: false, windowsHide: true });
  let stdout = '', stderr = '';
  child.stdout.setEncoding('utf8').on('data', value => { stdout += value; });
  child.stderr.setEncoding('utf8').on('data', value => { stderr += value; });
  const done = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => { child.kill(); reject(new Error('fixture child timeout')); }, 20000);
    child.once('error', error => { clearTimeout(timeout); reject(error); });
    child.once('close', status => { clearTimeout(timeout); resolve({ status, stdout, stderr }); });
  });
  child.stdin.end(JSON.stringify({ sources, body }));
  return { child, done };
}

async function waitForFixture(path) {
  const started = Date.now();
  while (Date.now() - started < 12000) {
    try { await readFile(path); return; } catch (error) { if (error.code !== 'ENOENT') throw error; }
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  throw new Error('fixture barrier timeout');
}

function isolatedMutexSources() {
  const productionPrefix = 'Global\\Stephanos.VrResourceGovernor.V1.';
  const fixturePrefix = 'Global\\Stephanos.GovernorFixture.' + randomUUID() + '.';
  assert.equal(governor.split(productionPrefix).length, 2);
  assert.equal(caretaker.split(productionPrefix).length, 1);
  // The only substitution isolates the kernel name. Both actual adapters,
  // SID/DACL validation, acquisition and action/lifecycle paths remain real.
  return [governor.replace(productionPrefix, fixturePrefix), caretaker.replace(productionPrefix, fixturePrefix)];
}

function fixtureStatePaths(root) {
  return String.raw`
    $env:USERPROFILE='${root.replaceAll("'", "''")}'
    $stateRoot=Join-Path $env:USERPROFILE 'Documents\Stephanos-openclaw-workspace\vr'
    $statePath=Join-Path $stateRoot 'vr-resource-governor-current.json'
    $overridePath=Join-Path $stateRoot 'gaming-resource-override.json'
    $preparePath=Join-Path $stateRoot 'gaming-resource-prepare.json'
    $script:governorNativeProbeOwnedHold=$false
    $script:governorMutationOwner=$null
  `;
}

const fixtureBarrierWait = path => String.raw`
  $clock=[Diagnostics.Stopwatch]::StartNew()
  while(-not (Test-Path -LiteralPath '${path.replaceAll("'", "''")}')) {
    if($clock.Elapsed.TotalSeconds -gt 12){throw 'fixture barrier timeout'}
    Start-Sleep -Milliseconds 10
  }
`;

const fakeChild = String.raw`
$script:governorNativeClock=[Diagnostics.Stopwatch]::StartNew()
function Set-GovernorNativeCustodyHold { param([bool]$Held=$true) $script:held=$Held }
function Resolve-OllamaExecutable { return 'C:\fixture\ollama.exe' }
function Get-Command { [CmdletBinding()]param($Name,$CommandType) [pscustomobject]@{Source='C:\fixture\nvidia-smi.exe'} }
$fake=[pscustomobject]@{
 StartInfo=[pscustomobject]@{FileName='';Arguments='';UseShellExecute=$true;CreateNoWindow=$false;RedirectStandardOutput=$false;RedirectStandardError=$false}
 HasExited=$true;ExitCode=0;Killed=$false;Disposed=$false;CleanupFails=$false
 StandardOutput=[IO.StreamReader]::new([IO.MemoryStream]::new([Text.Encoding]::UTF8.GetBytes($outputText)))
 StandardError=[IO.StreamReader]::new([IO.MemoryStream]::new([Text.Encoding]::UTF8.GetBytes($errorText)))
}
$fake | Add-Member ScriptMethod Start { return $true }
$fake | Add-Member ScriptMethod WaitForExit { param($milliseconds) if($milliseconds -eq 10){Start-Sleep -Milliseconds 1};return $this.HasExited }
$fake | Add-Member ScriptMethod Kill { $this.Killed=$true;if(-not $this.CleanupFails){$this.HasExited=$true} }
$fake | Add-Member ScriptMethod Dispose { $this.Disposed=$true;$this.StandardOutput.Dispose();$this.StandardError.Dispose() }
function New-Object {
 [CmdletBinding()]param([string]$TypeName,[object[]]$ArgumentList)
 if($TypeName -eq 'System.Diagnostics.Process'){return $fake}
 Microsoft.PowerShell.Utility\New-Object @PSBoundParameters
}
`;

const caretakerObservationFixture = String.raw`
    $script:observations=0;$script:lifecycleCalls=0;$script:sleeps=0;$script:expectedIds=@()
    $script:governorMutationOwner=$null
    function Get-VrResourceGovernorProcesses {
      $script:observations++;$script:vrGovernorInventoryComplete=$true
      return [pscustomobject]@{ProcessId=(100+$script:observations)}
    }
    function Get-VrResourceGovernorProgress {param($Process) [pscustomobject]@{updatedAtUtc='2026-11-18T00:00:00Z'}}
    function Test-VrResourceGovernorProcessCurrent {param($Process) return $false}
    function Wait-VrResourceGovernorProgress {throw 'STALE_SOURCE_MUST_NOT_WAIT_FOR_PROGRESS'}
    function Start-Sleep {param($Milliseconds)
      if($Milliseconds -ne 500 -or $null -ne $script:governorMutationOwner){throw 'RETRY_SLEEP_BOUNDARY'}
      $script:sleeps++
    }
    function New-FixtureLifecycleResult {param([string]$Blocker='')
      [pscustomobject]@{blocker=$Blocker;restartRequested=$false;startRequested=$false;stopped=0;startedPid=0;baseline=''}
    }
`;

test('caretaker observation refreshes every expected owner after transient pre-mutation refusal', {skip:!windows},()=>{
  const result=run(caretakerObservationFixture+String.raw`
    function Get-VrResourceGovernorProcesses {
      $script:observations++
      $script:vrGovernorInventoryComplete=$script:observations -gt 1
      if(-not $script:vrGovernorInventoryComplete){return @()}
      return [pscustomobject]@{ProcessId=(100+$script:observations)}
    }
    function Invoke-VrResourceGovernorLifecycle {param($ExpectedProcess,$ExpectedAbsent,$ProgressProven,$ExpectedProgress)
      $script:lifecycleCalls++;$script:expectedIds+=,$(if($ExpectedProcess){$ExpectedProcess.ProcessId}else{0})
      if($ExpectedAbsent -or $ProgressProven){throw 'UNPROVEN_ABSENCE_OR_PROGRESS'}
      if($script:lifecycleCalls -eq 1){return New-FixtureLifecycleResult 'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_OWNER_UNPROVEN'}
      if($script:lifecycleCalls -eq 2){return New-FixtureLifecycleResult 'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_BUSY'}
      return New-FixtureLifecycleResult
    }
    $result=Invoke-VrResourceGovernorObservedLifecycle
    [pscustomobject]@{blocker=$result.blocker;observations=$script:observations;calls=$script:lifecycleCalls;sleeps=$script:sleeps;expectedIds=$script:expectedIds}|ConvertTo-Json -Compress
  `,[caretaker]);
  assert.deepEqual(result,{blocker:'',observations:3,calls:3,sleeps:2,expectedIds:[0,102,103]});
});

test('caretaker observation state model never retries mutation, custody uncertainty or a terminal result', {skip:!windows},()=>{
  const rows=run(caretakerObservationFixture+String.raw`
    $rows=@()
    foreach($mode in @('success','custody','starting','recycle-failed','start-failed','unknown','restart-requested','start-requested','stopped','started')){
      $script:observations=0;$script:lifecycleCalls=0;$script:sleeps=0;$script:mode=$mode
      function Invoke-VrResourceGovernorLifecycle {param($ExpectedProcess,$ExpectedAbsent,$ProgressProven,$ExpectedProgress)
        $script:lifecycleCalls++
        if($script:lifecycleCalls -eq 1){return New-FixtureLifecycleResult 'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_BUSY'}
        $r=New-FixtureLifecycleResult 'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_OWNER_UNPROVEN'
        switch($script:mode){
          'success'{$r.blocker=''}
          'custody'{$r.blocker='SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_CHILD_CUSTODY_UNPROVEN'}
          'starting'{$r.blocker='SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_STARTING'}
          'recycle-failed'{$r.blocker='SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_STALE_RECYCLE_FAILED'}
          'start-failed'{$r.blocker='SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_START_FAILED'}
          'unknown'{$r.blocker='UNRECOGNIZED'}
          'restart-requested'{$r.restartRequested=$true}
          'start-requested'{$r.startRequested=$true}
          'stopped'{$r.stopped=1}
          'started'{$r.startedPid=42}
        };return $r
      }
      $result=Invoke-VrResourceGovernorObservedLifecycle
      $rows+=,[pscustomobject]@{mode=$mode;calls=$script:lifecycleCalls;observations=$script:observations;sleeps=$script:sleeps}
    };ConvertTo-Json -InputObject $rows -Compress
  `,[caretaker]);
  assert.equal(rows.length,10);
  for(const row of rows)assert.deepEqual(row,{mode:row.mode,calls:2,observations:2,sleeps:1});
});

test('caretaker observation has a finite attempt bound when no owner can be proven', {skip:!windows},()=>{
  const result=run(caretakerObservationFixture+String.raw`
    function Invoke-VrResourceGovernorLifecycle {param($ExpectedProcess,$ExpectedAbsent,$ProgressProven,$ExpectedProgress)
      $script:lifecycleCalls++;return New-FixtureLifecycleResult 'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_OWNER_UNPROVEN'
    }
    $result=Invoke-VrResourceGovernorObservedLifecycle
    [pscustomobject]@{blocker=$result.blocker;calls=$script:lifecycleCalls;observations=$script:observations;sleeps=$script:sleeps}|ConvertTo-Json -Compress
  `,[caretaker]);
  assert.deepEqual(result,{blocker:'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_OWNER_UNPROVEN',calls:24,observations:24,sleeps:23});
});

test('caretaker observation deadline expires before lifecycle admission after a slow census', {skip:!windows},()=>{
  const result=run(caretakerObservationFixture+String.raw`
    function Get-VrResourceGovernorProcesses {
      $script:observations++;[Threading.Thread]::Sleep(12020);$script:vrGovernorInventoryComplete=$true
      return [pscustomobject]@{ProcessId=101}
    }
    function Invoke-VrResourceGovernorLifecycle {$script:lifecycleCalls++;throw 'EXPIRED_OBSERVATION_DISPATCHED'}
    $result=Invoke-VrResourceGovernorObservedLifecycle
    [pscustomobject]@{blocker=$result.blocker;calls=$script:lifecycleCalls;observations=$script:observations;sleeps=$script:sleeps}|ConvertTo-Json -Compress
  `,[caretaker]);
  assert.deepEqual(result,{blocker:'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_OWNER_UNPROVEN',calls:0,observations:1,sleeps:0});
});

const cpuFixture = root => fixtureStatePaths(root) + String.raw`
    $script:governorMutationOwner=[pscustomobject]@{acquired=$true;abandoned=$false}
    $telemetryPath=Join-Path $stateRoot 'events.jsonl';$lightweightModel='llama3.2:3b'
    $script:governorDependencyHealthy=$true
    function Append-TelemetryEvent {param($Payload)}
    $signal=[pscustomobject]@{active=$false;flatGameActive=$false;airLinkActive=$false;realAirLinkActive=$false;virtualAirLinkTestActive=$false}
    $effective=[pscustomobject]@{active=$false;phase='NORMAL';overrideMode='AUTO';lease=[pscustomobject]@{active=$false}}
    function Publish-CpuFixture {
      $script:governorCpuProbeCycleId=''
      $script:governorNativeClock=[Diagnostics.Stopwatch]::StartNew()
      $script:governorDependencyHealthy=$true
      $null=Write-GovernorState -Phase NORMAL -OverrideMode AUTO -CooldownUntilUtc '' -ZeroLocalModelInvariant $true -HeavyModelsAfter @()
    }
    Publish-CpuFixture
`;

test('game census preserves the detection model across window, path and fallback failures', {skip:!windows},()=>{
  const rows=run(String.raw`
    $env:STEPHANOS_GAME_PROCESS_NAMES='CustomGame';$env:STEPHANOS_GAME_LIBRARY_ROOTS='C:\CustomGames'
    function Get-ParentProcessInfo {param($ProcessId) [pscustomobject]@{processId=0;processName='';executablePath=''}}
    function Test-WindowsGamePresenceActive {return $script:presence}
    function Get-Process {param($ErrorAction) return $script:fixtureProcess}
    $rows=@()
    foreach($name in @('Starfield','CustomGame','Background','steam')){
      foreach($pathMode in @('library','custom-library','outside','unreadable')){
        foreach($windowMode in @('present','absent','unreadable')){
          foreach($presence in @($false,$true)){
            $script:presence=$presence;$script:pathReads=0;$script:windowReads=0
            $script:fixturePathMode=$pathMode;$script:fixtureWindowMode=$windowMode
            $script:fixtureProcess=[pscustomobject]@{Id=100;ProcessName=$name}
            $script:fixtureProcess|Add-Member ScriptProperty Path {
              $script:pathReads++
              switch($script:fixturePathMode){
                'library'{return 'C:\SteamLibrary\steamapps\common\Example\game.exe'}
                'custom-library'{return 'C:\CustomGames\Example\game.exe'}
                'outside'{return 'C:\Windows\background.exe'}
                'unreadable'{throw 'FIXTURE_PATH_UNREADABLE'}
              }
            }
            $script:fixtureProcess|Add-Member ScriptProperty MainWindowHandle {
              $script:windowReads++
              if($script:fixtureWindowMode -eq 'unreadable'){throw 'FIXTURE_WINDOW_UNREADABLE'}
              if($script:fixtureWindowMode -eq 'present'){return 123};return 0
            }
            $signal=Get-FlatGameSignal
            $rows+=,[pscustomobject]@{name=$name;pathMode=$pathMode;windowMode=$windowMode;presence=$presence;active=$signal.active;selected=$signal.processName;pathReads=$script:pathReads;windowReads=$script:windowReads}
          }
        }
      }
    }
    ConvertTo-Json -InputObject $rows -Compress
  `);
  assert.equal(rows.length,96);
  for(const row of rows){
    const excluded=row.name==='steam';
    const known=['Starfield','CustomGame'].includes(row.name);
    const visible=row.windowMode==='present';
    const library=['library','custom-library'].includes(row.pathMode);
    const detected=!excluded&&(known||(visible&&library));
    const context=JSON.stringify(row);
    assert.equal(row.active,detected||row.presence,context);
    assert.equal(row.selected,detected?row.name:row.presence?'GameBarPresenceWriter':'',context);
    assert.equal(row.pathReads,!excluded&&(known||visible)?1:0,context);
    assert.equal(row.windowReads,!excluded&&!known?1:0,context);
  }
});

test('background census size cannot multiply expensive path observations or change first matching game', {skip:!windows},()=>{
  const result=run(String.raw`
    $env:STEPHANOS_GAME_PROCESS_NAMES='';$env:STEPHANOS_GAME_LIBRARY_ROOTS=''
    $script:pathReads=0;$script:fixtureProcesses=@()
    function Get-ParentProcessInfo {param($ProcessId) [pscustomobject]@{processId=0;processName='';executablePath=''}}
    function Test-WindowsGamePresenceActive {return $false}
    function Get-Process {param($ErrorAction) return $script:fixtureProcesses}
    for($i=0;$i -lt 500;$i++){
      $p=[pscustomobject]@{Id=($i+1);ProcessName=('background'+$i);MainWindowHandle=0}
      $p|Add-Member ScriptProperty Path {$script:pathReads++;throw 'NON_CANDIDATE_PATH_MUST_NOT_BE_OBSERVED'}
      $script:fixtureProcesses+=,$p
    }
    $script:fixtureProcesses+=,[pscustomobject]@{Id=600;ProcessName='FirstLibraryGame';MainWindowHandle=1;Path='C:\XboxGames\Example\game.exe'}
    $script:fixtureProcesses+=,[pscustomobject]@{Id=601;ProcessName='Starfield';MainWindowHandle=0;Path='C:\games\Starfield.exe'}
    $signal=Get-FlatGameSignal
    [pscustomobject]@{selected=$signal.processName;active=$signal.active;unnecessaryPathReads=$script:pathReads}|ConvertTo-Json -Compress
  `);
  assert.deepEqual(result,{selected:'FirstLibraryGame',active:true,unnecessaryPathReads:0});
});

test('CPU continuation comes only from unchanged complete publication and closes every denial edge', {skip:normalNativeSkip}, async t=>{
  const root=await realpath(await mkdtemp(join(tmpdir(),'governor-cpu-')));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const rows=run(cpuFixture(root)+String.raw`
    $rows=@()
    foreach($mode in @('valid','changed-bytes','duplicate-json','foreign-owner','held','unknown','gaming','prepare','override','stale','future','expired-cycle','signal-unknown','active-signal')){
      Publish-CpuFixture
      $state=Read-GovernorState
      if($mode -ceq 'held'){$state.nativeProbeCustodyHeld=$true}
      if($mode -ceq 'unknown'){$state.dependencyObservationKnown=$false}
      if($mode -ceq 'gaming'){$state.flatGameActive=$true}
      if($mode -ceq 'stale'){$state.updatedAtUtc=[DateTime]::UtcNow.AddSeconds(-11).ToString('o')}
      if($mode -ceq 'future'){$state.updatedAtUtc=[DateTime]::UtcNow.AddSeconds(10).ToString('o')}
      if($mode -in @('held','unknown','gaming','stale','future')){
        # Adversarial producer model: permit its exact bytes past the digest
        # boundary to exercise the independent typed policy checks as well.
        $json=$state|ConvertTo-Json -Depth 8
        [IO.File]::WriteAllText($statePath,$json,[Text.UTF8Encoding]::new($false))
        $script:governorCpuPriorStateSha256=Get-GovernorBytesDigestV1 ([Text.Encoding]::UTF8.GetBytes($json))
      }
      if($mode -ceq 'changed-bytes'){[IO.File]::AppendAllText($statePath,' ')}
      if($mode -ceq 'duplicate-json'){[IO.File]::WriteAllText($statePath,([IO.File]::ReadAllText($statePath).Insert(1,'"active":true,')))}
      if($mode -ceq 'foreign-owner'){$script:governorCpuPriorStateSha256=''}
      if($mode -ceq 'prepare'){[IO.File]::WriteAllText($preparePath,'{}')}
      if($mode -ceq 'override'){$null=Write-OverrideMode -Mode FORCE_OFF}
      if($mode -ceq 'expired-cycle'){$script:governorNativeClock=[pscustomobject]@{Elapsed=[pscustomobject]@{TotalMilliseconds=5001}}}
      if($mode -ceq 'signal-unknown'){$signal.active='false'}
      if($mode -ceq 'active-signal'){$signal.active=$true}
      Start-GovernorCpuProbeContinuity -Signal $signal -Effective $effective
      $after=Read-GovernorState
      $grant=$null;if($after.PSObject.Properties['cpuProbeContinuity']){$grant=$after.cpuProbeContinuity}
      $rows+=,[pscustomobject]@{mode=$mode;granted=($null -ne $grant -and $grant.allowed -eq $true);grant=$grant}
      Revoke-GovernorCpuProbeContinuity
      $signal.active=$false
      if(Test-Path -LiteralPath $preparePath){[IO.File]::Delete($preparePath)}
      if(Test-Path -LiteralPath $overridePath){[IO.File]::Delete($overridePath)}
      # These adversarial fixtures launched no native child.
      if($mode -ceq 'held'){[IO.File]::Delete($statePath)}
    }
    ConvertTo-Json -InputObject $rows -Depth 8 -Compress
  `);
  for(const row of rows)assert.equal(row.granted,row.mode==='valid',row.mode);
  const grant=rows[0].grant;
  assert.equal(typeof grant.ownerCreationFileTime,'string');
  assert.ok(Date.parse(grant.expiresAtUtc)-Date.parse(grant.observedAtUtc)<=5000);
});

test('CPU grant revocation never skips retained-child cleanup even if its state write fails', {skip:!windows},()=>{
  const result=run(String.raw`$outputText='';$errorText=''
    ${fakeChild}
    $fake.HasExited=$false
    function Revoke-GovernorCpuProbeContinuity {throw 'FIXTURE_REVOCATION_IO_FAILURE'}
    $reason='';try{$null=Invoke-GovernorNativeProbe -Operation GpuSnapshot}catch{$reason=$_.Exception.Message}
    [pscustomobject]@{reason=$reason;killed=$fake.Killed;disposed=$fake.Disposed;exitWitness=$script:governorNativeProbeExitProven;known=$script:governorDependencyHealthy}|ConvertTo-Json -Compress
  `);
  assert.deepEqual(result,{reason:'GOVERNOR_CPU_PROBE_REVOCATION_UNPROVEN',killed:true,disposed:true,exitWitness:true,known:false});
});

test('reconciliation exceptions revoke the owned CPU grant before releasing mutation ownership', {skip:normalNativeSkip},async t=>{
  const root=await realpath(await mkdtemp(join(tmpdir(),'governor-cpu-revoke-')));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const result=run(cpuFixture(root)+String.raw`
    function Get-GpuSnapshot {throw 'FIXTURE_DEPENDENCY_FAILURE'}
    $reason='';try{$null=Invoke-Reconcile -Signal $signal -Effective $effective}catch{$reason=$_.Exception.Message}
    $state=Read-GovernorState
    [pscustomobject]@{reason=$reason;allowed=$state.cpuProbeContinuity.allowed;cycle=$script:governorCpuProbeCycleId}|ConvertTo-Json -Compress
  `);
  assert.deepEqual(result,{reason:'FIXTURE_DEPENDENCY_FAILURE',allowed:false,cycle:''});
});

test('actual Windows producer and native consumer bind one live owner and deny it after exit', {skip:normalNativeSkip},async t=>{
  const root=await realpath(await mkdtemp(join(tmpdir(),'governor-cpu-native-')));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const ready=join(root,'ready');const release=join(root,'release');
  const producer=launch(cpuFixture(root)+String.raw`
    Start-GovernorCpuProbeContinuity -Signal $signal -Effective $effective
    # No native child is launched in this isolated state/identity fixture.
    Set-GovernorNativeCustodyHold -Held $true -Operation GpuSnapshot -CommandSha256 ('a'*64)
    [IO.File]::WriteAllText('${ready.replaceAll("'","''")}','ready')
    ${fixtureBarrierWait(release)}
    [pscustomobject]@{released=$true}|ConvertTo-Json -Compress
  `,[governor]);
  const nativeDirectory=fileURLToPath(new URL('./windows/starfield-native-build/',import.meta.url));
  const observe=()=>spawnSync('python',[join(nativeDirectory,'governor_owner_fixture.py'),root],
    {encoding:'utf8',shell:false,windowsHide:true,timeout:10000});
  try{
    await waitForFixture(ready);
    const alive=observe();assert.equal(alive.status,0,alive.stderr);
    assert.deepEqual(JSON.parse(alive.stdout),{admitted:true,ownerLive:true});
  }finally{await writeFile(release,'release');}
  const terminal=await producer.done;assert.equal(terminal.status,0,terminal.stderr);
  const dead=observe();assert.equal(dead.status,0,dead.stderr);
  assert.deepEqual(JSON.parse(dead.stdout),{admitted:false,ownerLive:false});
});

test('native metadata admits only an actual non-administrator primary token and otherwise proves its typed refusal', {skip:!windows},()=>{
  const result=run(String.raw`
    $allowed=$false;$reason=''
    try{$null=Get-GovernorNativeMetadataApiV1;$allowed=$true}catch{$reason=$_.Exception.Message}
    [pscustomobject]@{allowed=$allowed;reason=$reason;initialized=($null -ne ('Stephanos.GovernorNativeMetadataV1' -as [type]))}|ConvertTo-Json -Compress
  `);
  assert.equal(result.allowed,nativeContext.normal);
  assert.equal(result.initialized,nativeContext.normal);
  assert.equal(result.reason,nativeContext.normal?'':'GOVERNOR_NATIVE_CONTEXT_UNPROVEN');
});

test('real normal-user direct metadata observes native boot and bounded process snapshot without a child or state write', { skip: normalNativeSkip }, () => {
  const result = run(String.raw`
    $script:governorRecoveryLastElapsed=0.0
    $clock=[Diagnostics.Stopwatch]::StartNew()
    $epoch=Get-GovernorNativeEpochV1
    $api=Get-GovernorNativeMetadataApiV1
    $command=Read-GovernorNativeCommandV1 ($api::GetCurrentProcess())
    $rows=@(Get-GovernorProbeCandidatesV1 $clock)
    [pscustomobject]@{bootKnown=($epoch.bootIdentifier -match '^[a-f0-9]{32}$');machineKnown=($epoch.machineHash -match '^[a-f0-9]{64}$');ownerCurrent=($epoch.ownerProcessId -eq $PID);birthKnown=($epoch.ownerCreationFileTime -gt 0);ownCommandObserved=($command -match 'powershell\.exe' -and $command -match '-EncodedCommand');closedCount=$rows.Count;elapsed=$clock.ElapsedMilliseconds;nativeChildStarted=$false;stateWritten=$false}|ConvertTo-Json -Compress
  `);
  assert.equal(result.bootKnown, true);
  assert.equal(result.machineKnown, true);
  assert.equal(result.ownerCurrent, true);
  assert.equal(result.birthKnown, true);
  assert.equal(result.ownCommandObserved, true);
  assert.ok(result.closedCount >= 0 && result.closedCount <= 64);
  assert.ok(result.elapsed <= 5000);
  assert.equal(result.nativeChildStarted, false);
  assert.equal(result.stateWritten, false);
});

test('definition-only import preserves an existing owner and executes neither ObserveAdmission nor Watch', { skip: !windows }, () => {
  const result=run(String.raw`
    $saved=$script:governorMutationOwner;$statePath='fixture-sentinel';$script:governorDependencyHealthy=$false
    function Get-CimInstance {throw 'IMPORT_OBSERVED_NATIVE_DATA'}
    function Start-Process {throw 'IMPORT_STARTED_PROCESS'}
    function Get-GovernorNativeMetadataApiV1 {throw 'IMPORT_INITIALIZED_NATIVE'}
    . ([scriptblock]::Create($inputData.sources[0])) -Action ObserveAdmission
    [pscustomobject]@{ownerPreserved=[object]::ReferenceEquals($saved,$script:governorMutationOwner);pathPreserved=($statePath -ceq 'fixture-sentinel');dependencyPreserved=($script:governorDependencyHealthy -eq $false);nativeTypeLoaded=($null -ne ('Stephanos.GovernorNativeMetadataV1' -as [type]));returned=$true}|ConvertTo-Json -Compress
  `);
  assert.deepEqual(result,{ownerPreserved:true,pathPreserved:true,dependencyPreserved:true,nativeTypeLoaded:false,returned:true});
});

test('epoch/state binding exhausting the cycle prevents native Start and proves only no-launch cleanup', {skip:!windows},()=>{
  const result=run(String.raw`$outputText='';$errorText=''
    ${fakeChild}
    $script:governorNativeClock=[pscustomobject]@{Elapsed=[pscustomobject]@{TotalMilliseconds=0.0}}
    $script:started=0
    $fake|Add-Member ScriptMethod Start {$script:started++;return $true} -Force
    function Set-GovernorNativeCustodyHold {param([bool]$Held=$true) $script:held=$Held;if($Held){$script:governorNativeClock.Elapsed.TotalMilliseconds=5001.0}}
    $result=Invoke-GovernorNativeProbe -Operation GpuSnapshot
    [pscustomobject]@{reason=$result.reason;started=$script:started;held=$script:held;exitWitness=$script:governorNativeProbeExitProven}|ConvertTo-Json -Compress
  `);
  assert.deepEqual(result,{reason:'CYCLE_DEADLINE',started:0,held:false,exitWitness:true});
});

test('a Start returning after its allowance enters retained-child cleanup without renewing the probe budget', {skip:!windows},()=>{
  const result=run(String.raw`$outputText='';$errorText=''
    ${fakeChild}
    $script:governorNativeClock=[pscustomobject]@{Elapsed=[pscustomobject]@{TotalMilliseconds=0.0}}
    $fake.HasExited=$false
    $fake|Add-Member ScriptMethod Start {$script:governorNativeClock.Elapsed.TotalMilliseconds=5001.0;return $true} -Force
    $result=Invoke-GovernorNativeProbe -Operation GpuSnapshot
    [pscustomobject]@{ok=$result.ok;reason=$result.reason;killed=$fake.Killed;disposed=$fake.Disposed;held=$script:held;exitWitness=$script:governorNativeProbeExitProven}|ConvertTo-Json -Compress
  `);
  assert.deepEqual(result,{ok:false,reason:'PROBE_TIMEOUT',killed:true,disposed:true,held:false,exitWitness:true});
});

test('prospective attempts bind the actual owner and epoch before launch and cannot clear without their exact retained-exit witness', {skip:normalNativeSkip},async t=>{
  const root=await realpath(await mkdtemp(join(tmpdir(),'governor-attempt-binding-')));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const result=run(fixtureStatePaths(root)+String.raw`
    $actualEpoch=Get-GovernorNativeEpochV1
    $script:fixtureEpoch=$actualEpoch
    function Get-GovernorNativeEpochV1 {if($script:fixtureEpoch -ceq 'THROW'){throw 'NATIVE_EPOCH_UNOBSERVED'};return $script:fixtureEpoch}
    $script:governorMutationOwner=[pscustomobject]@{acquired=$true;abandoned=$false}
    $rows=@()
    foreach($mode in @('unobserved','typed-owner-invalid','no-exit','changed-attempt','changed-epoch','retained-exit')){
      $script:governorNativeProbeOwnedHold=$false;$script:governorNativeAttemptDigest='';$script:governorNativeProbeExitProven=$false
      if(Test-Path -LiteralPath $statePath){[IO.File]::Delete($statePath)}
      $script:fixtureEpoch=$actualEpoch
      if($mode -ceq 'unobserved'){$script:fixtureEpoch='THROW'}
      if($mode -ceq 'typed-owner-invalid'){$script:fixtureEpoch=$actualEpoch|ConvertTo-Json|ConvertFrom-Json;$script:fixtureEpoch.ownerProcessId=[string]$PID}
      $bound=$false;try{Set-GovernorNativeCustodyHold -Held $true -Operation OllamaInventory -CommandSha256 ('a'*64);$bound=$true}catch{}
      $before=Read-GovernorState
      if($mode -ceq 'changed-attempt'){$before.nativeProbeAttempt.commandSha256='b'*64;[IO.File]::WriteAllText($statePath,($before|ConvertTo-Json -Depth 8))}
      if($mode -ceq 'changed-epoch'){$script:fixtureEpoch=$actualEpoch|ConvertTo-Json|ConvertFrom-Json;$script:fixtureEpoch.bootIdentifier='f'*32}
      if($mode -in @('changed-attempt','changed-epoch','retained-exit')){$script:governorNativeProbeExitProven=$true}
      $cleared=$false;try{Set-GovernorNativeCustodyHold -Held $false;$cleared=$true}catch{}
      $after=Read-GovernorState
      $rows+=,[pscustomobject]@{mode=$mode;bound=$bound;phase=$before.nativeProbeAttempt.phase;boot=$before.nativeProbeAttempt.bootIdentifier;ownerMatches=($before.nativeProbeAttempt.ownerProcessId -eq $PID);cleared=$cleared;held=$after.nativeProbeCustodyHeld;local=$after.localModelAllowed;heavy=$after.heavyModelAllowed;known=$after.dependencyObservationKnown}
    }
    ConvertTo-Json -InputObject $rows -Compress
  `);
  assert.equal(result.length,6);
  for(const row of result){
    const observed=!['unobserved','typed-owner-invalid'].includes(row.mode);
    assert.equal(row.bound,observed,row.mode);
    assert.equal(row.phase,observed?'BOUND':'PREPARING',row.mode);
    if(!observed)assert.equal(row.boot,'UNOBSERVED');
    assert.equal(row.ownerMatches,true,row.mode);
    assert.equal(row.cleared,row.mode==='retained-exit',row.mode);
    assert.equal(row.held,row.mode!=='retained-exit',row.mode);
    for(const field of ['local','heavy','known'])assert.equal(row[field],false,row.mode+':'+field);
  }
});

test('native command decoder rejects status, length, pointer and UTF16 adversaries inside the owned 64KiB buffer', {skip:!windows},()=>{
  const result=run(String.raw`
    class CommandMetadataFixture {
      static [string]$Mode
      static [int] NtQueryInformationProcess([IntPtr]$h,[int]$kind,[IntPtr]$buffer,[uint32]$size,[ref]$actual){
        if($kind -ne 60 -or $size -ne 65536){throw 'UNEXPECTED_QUERY'}
        $text=[Text.Encoding]::Unicode.GetBytes('C:\fixture\ollama.exe serve')
        $actual.Value=[uint32](16+$text.Length)
        [Runtime.InteropServices.Marshal]::WriteInt16($buffer,[int16]$text.Length)
        [Runtime.InteropServices.Marshal]::WriteInt16($buffer,2,[int16]$text.Length)
        [Runtime.InteropServices.Marshal]::WriteIntPtr($buffer,8,[IntPtr]::Add($buffer,16))
        [Runtime.InteropServices.Marshal]::Copy($text,0,[IntPtr]::Add($buffer,16),$text.Length)
        switch([CommandMetadataFixture]::Mode){
          'status'{return -1}
          'short'{$actual.Value=[uint32]15}
          'overflow'{$actual.Value=[uint32]65537}
          'odd'{[Runtime.InteropServices.Marshal]::WriteInt16($buffer,1)}
          'max-short'{[Runtime.InteropServices.Marshal]::WriteInt16($buffer,2,2)}
          'header-pointer'{[Runtime.InteropServices.Marshal]::WriteIntPtr($buffer,8,$buffer)}
          'end-pointer'{[Runtime.InteropServices.Marshal]::WriteIntPtr($buffer,8,[IntPtr]::Add($buffer,[int]$actual.Value))}
          'reserved'{[Runtime.InteropServices.Marshal]::WriteInt32($buffer,4,1)}
          'nul'{[Runtime.InteropServices.Marshal]::WriteInt16($buffer,16,0)}
          'surrogate'{[Runtime.InteropServices.Marshal]::WriteInt16($buffer,16,-10240)}
        }
        return 0
      }
    }
    function Get-GovernorNativeMetadataApiV1 {return [CommandMetadataFixture]}
    $rows=@()
    foreach($mode in @('valid','status','short','overflow','odd','max-short','header-pointer','end-pointer','reserved','nul','surrogate')){
      [CommandMetadataFixture]::Mode=$mode;$accepted=$false
      try{$command=Read-GovernorNativeCommandV1 ([IntPtr]1);$accepted=$command -ceq 'C:\fixture\ollama.exe serve'}catch{}
      $rows+=,[pscustomobject]@{mode=$mode;accepted=$accepted}
    }
    ConvertTo-Json -InputObject $rows -Compress
  `);
  assert.equal(result.length,11);
  for(const row of result)assert.equal(row.accepted,row.mode==='valid',row.mode);
});

test('recovery clocks reject backward, nonfinite, malformed and exhausted observations', {skip:!windows},()=>{
  const result=run(String.raw`
    $rows=@()
    foreach($value in @(-1.0,[double]::NaN,[double]::PositiveInfinity,5001.0,'1')){
      $script:governorRecoveryLastElapsed=0.0;$allowed=$true
      try{Assert-GovernorRecoveryDeadlineV1 ([pscustomobject]@{Elapsed=[pscustomobject]@{TotalMilliseconds=$value}})}catch{$allowed=$false}
      $rows+=,$allowed
    }
    $script:governorRecoveryLastElapsed=2.0;$allowed=$true
    try{Assert-GovernorRecoveryDeadlineV1 ([pscustomobject]@{Elapsed=[pscustomobject]@{TotalMilliseconds=1.0}})}catch{$allowed=$false}
    $rows+=,$allowed
    ConvertTo-Json -InputObject $rows -Compress
  `);
  assert.deepEqual(result,Array(6).fill(false));
});

test('closed native census refuses malformed layout, names, duplicate identity and candidate overflow', {skip:!windows},()=>{
  const result=run(String.raw`
    class CensusMetadataFixture {
      static [string]$Mode
      static [int]$Rows
      static [IntPtr] CreateToolhelp32Snapshot([uint32]$flags,[uint32]$id){if($flags -ne 2 -or $id -ne 0){throw 'UNEXPECTED_SNAPSHOT'};return [IntPtr]1}
      static [bool] CloseHandle([IntPtr]$h){return [CensusMetadataFixture]::Mode -cne 'cleanup-failed'}
      static [void] Fill([IntPtr]$b){
        [CensusMetadataFixture]::Rows++
        for($i=0;$i -lt 568;$i+=8){[Runtime.InteropServices.Marshal]::WriteInt64($b,$i,0)}
        [Runtime.InteropServices.Marshal]::WriteInt32($b,568)
        $self=[Diagnostics.Process]::GetCurrentProcess().Id
        $id=$self;$name='powershell.exe'
        if([CensusMetadataFixture]::Rows -gt 1){$id=200000+[CensusMetadataFixture]::Rows;$name='ollama.exe'}
        switch([CensusMetadataFixture]::Mode){
          'bad-size'{[Runtime.InteropServices.Marshal]::WriteInt32($b,556)}
          'empty-name'{$name=''}
          'path-name'{$name='C:\ollama.exe'}
          'wrong-self'{$name='other.exe'}
          'duplicate'{$id=$self}
        }
        [Runtime.InteropServices.Marshal]::WriteInt32($b,8,$id)
        $encoded=[Text.Encoding]::Unicode.GetBytes($name)
        [Runtime.InteropServices.Marshal]::Copy($encoded,0,[IntPtr]::Add($b,44),$encoded.Length)
      }
      static [bool] Process32FirstW([IntPtr]$h,[IntPtr]$b){[CensusMetadataFixture]::Fill($b);return $true}
      static [bool] Process32NextW([IntPtr]$h,[IntPtr]$b){
        if([CensusMetadataFixture]::Mode -in @('duplicate','candidate-overflow')){[CensusMetadataFixture]::Fill($b);return $true}
        throw 'FIXTURE_CENSUS_INCOMPLETE'
      }
    }
    function Get-GovernorNativeMetadataApiV1 {return [CensusMetadataFixture]}
    $rows=@()
    foreach($mode in @('bad-size','empty-name','path-name','wrong-self','duplicate','candidate-overflow','incomplete','cleanup-failed')){
      [CensusMetadataFixture]::Mode=$mode;[CensusMetadataFixture]::Rows=0;$script:governorRecoveryLastElapsed=0.0;$accepted=$true
      try{$null=Get-GovernorProbeCandidatesV1 ([Diagnostics.Stopwatch]::StartNew())}catch{$accepted=$false}
      $rows+=,[pscustomobject]@{mode=$mode;accepted=$accepted;rows=[CensusMetadataFixture]::Rows}
    }
    ConvertTo-Json -InputObject $rows -Compress
  `);
  assert.equal(result.length,8);
  for(const row of result){assert.equal(row.accepted,false,row.mode);assert.ok(row.rows>0&&row.rows<=66,row.mode);}
  assert.equal(result.find(row=>row.mode==='candidate-overflow').rows,66,'reject the 65th candidate, never truncate to 64');
  assert.equal(result.find(row=>row.mode==='duplicate').rows,2);
});

test('only exact canonical serve identity can leave the native probe domain; foreign, active or changed identity stays held', {skip:!windows},()=>{
  const result=run(String.raw`
    class ServeMetadataFixture {
      static [string]$Mode
      static [string]$Path
      static [uint32] GetProcessId([IntPtr]$h){if([ServeMetadataFixture]::Mode -ceq 'wrong-pid'){return 43};return 42}
      static [uint32] WaitForSingleObject([IntPtr]$h,[uint32]$ms){if($ms -ne 0){throw 'UNBOUNDED_WAIT'};if([ServeMetadataFixture]::Mode -ceq 'exited'){return 0};return 258}
      static [bool] GetProcessTimes([IntPtr]$h,[ref]$born,[ref]$exited,[ref]$kernel,[ref]$user){$born.Value=[long]100;$exited.Value=[long]0;return $true}
      static [bool] QueryFullProcessImageNameW([IntPtr]$h,[uint32]$flags,[Text.StringBuilder]$image,[ref]$length){
        $candidatePath=[ServeMetadataFixture]::Path
        if([ServeMetadataFixture]::Mode -ceq 'foreign-image'){$candidatePath='C:\fixture\ollama.exe'}
        [void]$image.Append($candidatePath);$length.Value=[uint32]$candidatePath.Length;return $true
      }
    }
    [ServeMetadataFixture]::Path=Join-Path $env:LOCALAPPDATA 'Programs\Ollama\ollama.exe'
    function Get-GovernorNativeMetadataApiV1 {return [ServeMetadataFixture]}
    function Read-GovernorNativeCommandV1 {param([IntPtr]$Handle)
      if([ServeMetadataFixture]::Mode -ceq 'opaque'){throw 'GOVERNOR_RECOVERY_COMMAND_UNPROVEN'}
      $command='"'+[ServeMetadataFixture]::Path+'" serve'
      if([ServeMetadataFixture]::Mode -ceq 'ps'){$command='"'+[ServeMetadataFixture]::Path+'" ps'}
      if([ServeMetadataFixture]::Mode -ceq 'extra-argument'){$command+=' --fixture'}
      if([ServeMetadataFixture]::Mode -ceq 'case-change'){$command=$command.Replace(' serve',' Serve')}
      return $command
    }
    $rows=@()
    foreach($mode in @('valid','wrong-pid','exited','foreign-image','opaque','ps','extra-argument','case-change','changed-birth','changed-command')){
      [ServeMetadataFixture]::Mode=$mode
      $pin=[pscustomobject]@{handle=[IntPtr]1;processId=[uint32]42;birth=[long]0;image='';command=''}
      if($mode -ceq 'changed-birth'){$pin.birth=[long]99}
      if($mode -ceq 'changed-command'){$pin.command='different original command'}
      $allowed=$true;try{Assert-GovernorServePinV1 $pin}catch{$allowed=$false}
      $rows+=,[pscustomobject]@{mode=$mode;allowed=$allowed}
    }
    ConvertTo-Json -InputObject $rows -Compress
  `);
  assert.equal(result.length,10);
  for(const row of result)assert.equal(row.allowed,row.mode==='valid',row.mode);
});

test('legacy recovery archives the original under the real mutex and retires only custody after complete exclusion', {skip:normalNativeSkip},async t=>{
  const root=await realpath(await mkdtemp(join(tmpdir(),'governor-legacy-recovery-')));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const stateRoot=join(root,'Documents','Stephanos-openclaw-workspace','vr');
  await mkdir(stateRoot,{recursive:true});
  const original=JSON.stringify({schemaVersion:'stephanos.vr-resource-governor.v1',governorVersion:3,
    phase:'NORMAL',active:false,nativeProbeCustodyHeld:true,localModelAllowed:false,heavyModelAllowed:false,dependencyObservationKnown:false});
  await writeFile(join(stateRoot,'vr-resource-governor-current.json'),original);
  const result=run(fixtureStatePaths(root)+String.raw`
    $script:censuses=0
    function Get-GovernorProbeCandidatesV1 {param($Clock) Assert-GovernorRecoveryDeadlineV1 $Clock;$script:censuses++;return @()}
    $script:governorMutationOwner=Enter-GovernorMutationOwner
    try{
      $recovered=Invoke-GovernorHeldProbeRecoveryV1
      $state=Read-GovernorState
      $files=@(Get-ChildItem -LiteralPath (Join-Path $stateRoot 'governor-custody-recovery') -File)
      $archive=[IO.File]::ReadAllText($files[0].FullName)|ConvertFrom-Json
      [pscustomobject]@{recovered=$recovered;censuses=$script:censuses;held=$state.nativeProbeCustodyHeld;local=$state.localModelAllowed;heavy=$state.heavyModelAllowed;known=$state.dependencyObservationKnown;healthy=$state.evictionHealthy;archived=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($archive.originalBytesBase64));outcome=$archive.historicalOutcome;receipt=$state.nativeProbeRecoveryReceiptSha256;retirementClaim=$archive.restrictionRetired}|ConvertTo-Json -Compress
    }finally{Exit-GovernorMutationOwner -Owner $script:governorMutationOwner}
  `,[isolatedMutexSources()[0]]);
  assert.equal(result.recovered,true);
  assert.equal(result.censuses,3);
  assert.equal(result.archived,original);
  assert.equal(result.outcome,'UNKNOWN');
  for(const field of ['held','local','heavy','known','healthy','retirementClaim'])assert.equal(result[field],false,field);
  assert.match(result.receipt,/^[a-f0-9]{64}$/);
});

test('legacy current-domain uncertainty, races and malformed attempts never retire the original hold', {skip:normalNativeSkip},async t=>{
  const root=await realpath(await mkdtemp(join(tmpdir(),'governor-recovery-refusal-')));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const stateRoot=join(root,'Documents','Stephanos-openclaw-workspace','vr');await mkdir(stateRoot,{recursive:true});
  const result=run(fixtureStatePaths(root)+String.raw`
    Ensure-StateRoot
    # Only this adversarial fixture omits ancestor opens, so a sandbox account
    # lacking parent-profile traverse permission still reaches each state race.
    # The positive normal-operator case above retains the actual ancestor pins.
    function Open-GovernorRecoveryParentPinsV1 {param([string]$Directory) return @()}
    $results=@()
    foreach($mode in @('active-probe','opaque-census','second-census-changed','final-census-changed','changed-state','bad-attempt')){
      $state=[ordered]@{schemaVersion='stephanos.vr-resource-governor.v1';governorVersion=3;phase='NORMAL';active=$false;nativeProbeCustodyHeld=$true;localModelAllowed=$false;heavyModelAllowed=$false;dependencyObservationKnown=$false}
      if($mode -ceq 'bad-attempt'){$state.nativeProbeAttempt=[pscustomobject]@{schemaVersion='future-or-malformed';ownerProcessId='123'}}
      $original=$state|ConvertTo-Json -Depth 8 -Compress
      [IO.File]::WriteAllText($statePath,$original,[Text.UTF8Encoding]::new($false));$script:censuses=0
      function Get-GovernorProbeCandidatesV1 {param($Clock)
        $script:censuses++
        if($mode -ceq 'opaque-census'){throw 'GOVERNOR_RECOVERY_CENSUS_UNPROVEN'}
        if($mode -ceq 'active-probe' -or ($mode -ceq 'second-census-changed' -and $script:censuses -eq 2) -or ($mode -ceq 'final-census-changed' -and $script:censuses -eq 3)){return @([pscustomobject]@{processId=[uint32]42;name='nvidia-smi.exe'})}
        if($mode -ceq 'changed-state' -and $script:censuses -eq 1){$stream.Position=0;$changed=[Text.Encoding]::UTF8.GetBytes([Text.Encoding]::UTF8.GetString($original).Replace('NORMAL','GAMING'));$stream.Write($changed,0,$changed.Length);$stream.Flush($true)}
        return @()
      }
      $script:governorMutationOwner=Enter-GovernorMutationOwner
      try{$recovered=Invoke-GovernorHeldProbeRecoveryV1}finally{Exit-GovernorMutationOwner -Owner $script:governorMutationOwner}
      $held=Read-GovernorState
      $results+=,[pscustomobject]@{mode=$mode;recovered=$recovered;held=$held.nativeProbeCustodyHeld;local=$held.localModelAllowed;heavy=$held.heavyModelAllowed;censuses=$script:censuses}
    }
    ConvertTo-Json -InputObject $results -Compress
  `,[isolatedMutexSources()[0]]);
  assert.equal(result.length,6);
  const expectedCensuses={'active-probe':1,'opaque-census':1,'second-census-changed':2,'final-census-changed':3,'changed-state':2,'bad-attempt':0};
  for(const row of result){assert.equal(row.recovered,false,row.mode);assert.equal(row.held,true,row.mode);assert.equal(row.local,false,row.mode);assert.equal(row.heavy,false,row.mode);assert.equal(row.censuses,expectedCensuses[row.mode],row.mode);}
});

test('native probes are a closed finite surface with concurrent bounded stream reads', () => {
  assert.match(governor, /ValidateSet\('GpuSnapshot','OllamaInventory','OllamaStop'\)/);
  assert.match(governor, /StandardOutput\.ReadAsync/);
  assert.match(governor, /StandardError\.ReadAsync/);
  assert.match(governor, /governorNativeClock\.Elapsed\.TotalMilliseconds/);
  assert.doesNotMatch(governor, /ReadToEndAsync|WaitForExit\(\)|& \$(?:OllamaExecutable|command\.Source)/);
});

test('governor and caretaker use the same fixed SID-bound protected kernel owner', () => {
  for (const name of ['New-GovernorMutationMutex', 'Enter-GovernorMutationOwner',
    'Exit-GovernorMutationOwner', 'Assert-GovernorMutationOwner']) {
    const body = source => {
      const start = source.indexOf('function ' + name + ' {');
      assert.ok(start >= 0);
      const end = source.indexOf('\n}', start) + 2;
      return source.slice(start, end).replaceAll('\r\n', '\n');
    };
    assert.ok(body(governor));
    assert.equal(caretaker.includes('function ' + name + ' {'), false, 'the canonical owner is imported rather than duplicated');
  }
  assert.match(caretaker, /\. \$vrGovernorScript/);
  assert.match(governor, /Global\\Stephanos\.VrResourceGovernor\.V1\.' \+ \$userSid\.Value/);
  assert.match(governor, /SetAccessRuleProtection\(\$true, \$false\)/);
  assert.match(governor, /GetAccessControl\(\)/);
  assert.match(governor, /AbandonedMutexException/);
  const lifecycleStart = caretaker.indexOf('function Invoke-VrResourceGovernorLifecycle {');
  const lifecycle = caretaker.slice(lifecycleStart,
    caretaker.indexOf('\nfunction ', lifecycleStart + 1));
  assert.doesNotMatch(lifecycle, /Wait-VrResourceGovernorProgress/,
    'caretaker must release ownership before asking the new watcher to advance');
});

test('real concurrent owner makes every one-shot, Watch and caretaker busy without clearing its hold', { skip: normalNativeSkip }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'governor-mutex-busy-'));
  const stateRoot = join(root, 'Documents', 'Stephanos-openclaw-workspace', 'vr');
  await mkdir(stateRoot, { recursive: true });
  await writeFile(join(stateRoot, 'vr-resource-governor-current.json'), JSON.stringify({
    phase: 'NORMAL', active: false, localModelAllowed: true, profile: null, nativeProbeCustodyHeld: false,
  }));
  const sources = isolatedMutexSources();
  const ready = join(root, 'ready'), release = join(root, 'release');
  const owner = launch(fixtureStatePaths(root) + String.raw`
    $script:governorMutationOwner=Enter-GovernorMutationOwner
    try {
      Assert-GovernorMutationOwner
      Set-GovernorNativeCustodyHold -Held $true
      [IO.File]::WriteAllText('${ready.replaceAll("'", "''")}','ready')
      ${fixtureBarrierWait(release)}
      # Fixture-only exit witness: real retained-child cleanup is exercised by
      # the separate subprocess/cleanup tests, not this mutex contention case.
      $script:governorNativeProbeExitProven=$true
      Set-GovernorNativeCustodyHold -Held $false
      '{"released":true}'
    } finally {Exit-GovernorMutationOwner -Owner $script:governorMutationOwner}
  `, sources);
  t.after(async () => { await writeFile(release, 'release'); await owner.done; await rm(root, { recursive: true, force: true }); });
  await waitForFixture(ready);
  const heldBytes = await readFile(join(stateRoot, 'vr-resource-governor-current.json'), 'utf8');
  const r = run(fixtureStatePaths(root) + String.raw`
    $script:mutations=0
    function Write-OverrideMode {param($Mode) $script:mutations++;throw 'unexpected mode write'}
    function Clear-PrepareLease {$script:mutations++;throw 'unexpected lease clear'}
    function Write-PrepareLease {param($RequestedProcessName,$RequestedProfileName) $script:mutations++;throw 'unexpected lease write'}
    function Invoke-CurrentReconcile {$script:mutations++;throw 'unexpected reconcile'}
    function Get-VrResourceGovernorProcesses {$script:mutations++;throw 'unexpected census before busy refusal'}
    function Start-Process {$script:mutations++;throw 'unexpected start'}
    function Stop-VerifiedVrResourceGovernor {$script:mutations++;throw 'unexpected kill'}
    $reasons=@()
    foreach($Action in @('SetAuto','ForceOn','ForceOff','PrepareGaming','CancelPrepare','Status','Reconcile')) {
      $result=Invoke-GovernorOneShot
      $reasons+=,$result.state.blocker
      if($result.exitCode -ne 4){throw 'unexpected busy exit'}
    }
    $watch1=Invoke-GovernorWatchTick;$watch2=Invoke-GovernorWatchTick
    $caretaker=Invoke-VrResourceGovernorLifecycle -ExpectedAbsent $true -ProgressProven $false
    $held=[IO.File]::ReadAllText($statePath)|ConvertFrom-Json
    [pscustomobject]@{reasons=$reasons;watch1=$watch1;watch2=$watch2;caretaker=$caretaker.blocker;mutations=$script:mutations;held=$held.nativeProbeCustodyHeld}|ConvertTo-Json -Compress
  `, sources);
  assert.deepEqual(r.reasons, Array(7).fill('GOVERNOR_MUTATION_BUSY'));
  assert.equal(r.watch1, 'GOVERNOR_MUTATION_BUSY');
  assert.equal(r.watch2, 'GOVERNOR_MUTATION_BUSY');
  assert.equal(r.caretaker, 'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_BUSY');
  assert.equal(r.mutations, 0);
  assert.equal(r.held, true);
  assert.equal(await readFile(join(stateRoot, 'vr-resource-governor-current.json'), 'utf8'), heldBytes);
  await writeFile(release, 'release');
  const completed = await owner.done;
  assert.equal(completed.status, 0, completed.stderr);
  assert.deepEqual(JSON.parse(completed.stdout), { released: true });
  const resumed = run(fixtureStatePaths(root) + String.raw`
    $script:immediate=0;$script:lastGuardAt=[DateTime]::MinValue
    function Invoke-ImmediateVrModelEviction {Assert-GovernorMutationOwner;$script:immediate++;return $false}
    function Read-GovernorState {[pscustomobject]@{nativeProbeCustodyHeld=$false;phase='NORMAL';active=$false;reason='idle';overrideMode='AUTO';gameProcessName='';updatedAtUtc=[DateTime]::UtcNow.ToString('o')}}
    function Get-GamingSignal {[pscustomobject]@{gameProcessName=''}}
    function Resolve-EffectiveState {param($Signal,$PriorState) [pscustomobject]@{phase='NORMAL';active=$false;reason='idle';overrideMode='AUTO';profile=[pscustomobject]@{parkAllModels=$false}}}
    [pscustomobject]@{tick=(Invoke-GovernorWatchTick);immediate=$script:immediate}|ConvertTo-Json -Compress
  `, sources);
  assert.deepEqual(resumed, { tick: 'GOVERNOR_WATCH_TICK_COMPLETE', immediate: 1 });
});

test('one-shot Status fallback, mode mutation and exceptions release the actual kernel owner', { skip: !windows }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'governor-mutex-finally-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'Documents', 'Stephanos-openclaw-workspace', 'vr'), { recursive: true });
  const r = run(fixtureStatePaths(root) + String.raw`
    $script:fallbacks=0
    function Invoke-CurrentReconcile {Assert-GovernorMutationOwner;$script:fallbacks++;return [pscustomobject]@{evictionHealthy=$true}}
    $Action='Status';$status=Invoke-GovernorOneShot
    $normal=Enter-GovernorMutationOwner
    $normalReleased=$normal.acquired -and -not $normal.abandoned
    Exit-GovernorMutationOwner -Owner $normal
    $Action='SetAuto';$mode=Invoke-GovernorOneShot
    $override=[IO.File]::ReadAllText($overridePath)|ConvertFrom-Json
    function Invoke-CurrentReconcile {Assert-GovernorMutationOwner;throw 'fixture reconciliation failed'}
    $Action='Status'
    try {Invoke-GovernorOneShot|Out-Null;throw 'fixture expected exception'}catch{$reason=$_.Exception.Message}
    $after=Enter-GovernorMutationOwner
    $exceptionReleased=$after.acquired -and -not $after.abandoned
    Exit-GovernorMutationOwner -Owner $after
    [pscustomobject]@{status=$status.exitCode;fallbacks=$script:fallbacks;normalReleased=$normalReleased;mode=$override.mode;exception=$reason;exceptionReleased=$exceptionReleased}|ConvertTo-Json -Compress
  `, isolatedMutexSources());
  assert.deepEqual(r, { status: 0, fallbacks: 2, normalReleased: true, mode: 'AUTO',
    exception: 'fixture reconciliation failed', exceptionReleased: true });
});

test('actual abandoned kernel ownership retains restrictive custody and never starts a replacement', { skip: !windows }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'governor-mutex-abandoned-'));
  const stateRoot = join(root, 'Documents', 'Stephanos-openclaw-workspace', 'vr');
  await mkdir(stateRoot, { recursive: true });
  await writeFile(join(stateRoot, 'vr-resource-governor-current.json'), JSON.stringify({
    phase: 'NORMAL', active: false, nativeProbeCustodyHeld: false,
    localModelAllowed: true, heavyModelAllowed: true,
  }));
  const sources = isolatedMutexSources();
  const ready = join(root, 'ready'), opened = join(root, 'opened');
  const release = join(root, 'release'), exited = join(root, 'exited');
  const owner = launch(fixtureStatePaths(root) + String.raw`
    $script:governorMutationOwner=Enter-GovernorMutationOwner
    Assert-GovernorMutationOwner
    [IO.File]::WriteAllText('${ready.replaceAll("'", "''")}','ready')
    ${fixtureBarrierWait(release)}
    # Exit this fixture process without ReleaseMutex to exercise the actual
    # Windows abandonment result while another process retains an open handle.
    [Environment]::Exit(0)
  `, sources);
  let contender;
  t.after(async () => {
    await writeFile(release, 'release'); await writeFile(exited, 'exited');
    await Promise.allSettled([owner.done, contender?.done]);
    await rm(root, { recursive: true, force: true });
  });
  await waitForFixture(ready);
  contender = launch(fixtureStatePaths(root) + String.raw`
    $keeper=New-GovernorMutationMutex
    try {
      [IO.File]::WriteAllText('${opened.replaceAll("'", "''")}','opened')
      ${fixtureBarrierWait(exited)}
      $script:starts=0
      function Start-Process {$script:starts++;throw 'unexpected replacement'}
      $lifecycle=Invoke-VrResourceGovernorLifecycle -ExpectedAbsent $true -ProgressProven $false
      $held=[IO.File]::ReadAllText($statePath)|ConvertFrom-Json
      $Action='ForceOff'
      try {Invoke-GovernorOneShot|Out-Null;throw 'fixture expected inherited hold'}catch{$inherited=$_.Exception.Message}
      [pscustomobject]@{blocker=$lifecycle.blocker;starts=$script:starts;held=$held.nativeProbeCustodyHeld;heavy=$held.heavyModelAllowed;local=$held.localModelAllowed;healthy=$held.evictionHealthy;known=$held.dependencyObservationKnown;inherited=$inherited;overrideCreated=(Test-Path -LiteralPath $overridePath)}|ConvertTo-Json -Compress
    } finally {$keeper.Dispose()}
  `, sources);
  await waitForFixture(opened);
  await writeFile(release, 'release');
  const ownerResult = await owner.done;
  assert.equal(ownerResult.status, 0, ownerResult.stderr);
  await writeFile(exited, 'exited');
  const result = await contender.done;
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), {
    blocker: 'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_CHILD_CUSTODY_UNPROVEN', starts: 0,
    held: true, heavy: false, local: false, healthy: false, known: false,
    inherited: 'GOVERNOR_NATIVE_CHILD_EXIT_UNPROVEN', overrideCreated: false,
  });
});

test('caretaker rechecks progress after mutex acquisition and releases ownership after start failure', { skip: !windows }, () => {
  const r = run(String.raw`
    $script:governorMutationOwner=$null
    $born=[DateTime]::UtcNow.AddMinutes(-2)
    $process=[pscustomobject]@{ProcessId=4242;CreationDate=$born}
    function Get-VrResourceGovernorProcesses {$script:vrGovernorInventoryComplete=$true;return @($process)}
    function Get-VrResourceGovernorProgress {param($Process) return [pscustomobject]@{fresh=$true;updatedAtUtc=[DateTime]::UtcNow.ToString('o');custodyHeld=$false}}
    function Test-VrResourceGovernorProcessCurrent {param($Process) return $true}
    $script:mutations=0
    function Stop-VerifiedVrResourceGovernor {param($Process) $script:mutations++;throw 'unexpected recycle'}
    function Start-Process {$script:mutations++;throw 'fixture start failed'}
    $rechecked=Invoke-VrResourceGovernorLifecycle -ExpectedProcess $process -ProgressProven $false -ExpectedProgress ([DateTime]::UtcNow.AddSeconds(-5).ToString('o'))
    function Get-VrResourceGovernorProcesses {$script:vrGovernorInventoryComplete=$true;return @()}
    $env:USERPROFILE='C:\fixture-nonexistent-governor-mutex-test'
    function Get-VrResourceGovernorProgress {param($Process) return [pscustomobject]@{fresh=$false;updatedAtUtc='';custodyHeld=$false}}
    $vrGovernorScript='C:\fixture\governor.ps1';$powershellExecutable='C:\fixture\powershell.exe';$repoRoot='C:\fixture'
    $failed=Invoke-VrResourceGovernorLifecycle -ExpectedAbsent $true -ProgressProven $false
    $after=Enter-GovernorMutationOwner
    $released=$after.acquired -and -not $after.abandoned
    Exit-GovernorMutationOwner -Owner $after
    [pscustomobject]@{rechecked=$rechecked.blocker;recycled=$rechecked.restartRequested;failed=$failed.blocker;mutations=$script:mutations;released=$released}|ConvertTo-Json -Compress
  `, isolatedMutexSources());
  assert.deepEqual(r, { rechecked: '', recycled: false,
    failed: 'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_START_FAILED', mutations: 1, released: true });
});

test('actual native helper drains both streams and preserves fixed arguments', { skip: !windows }, () => {
  const r = run(`$outputText="NAME ID SIZE PROCESSOR UNTIL\n";$errorText='diagnostic'\n${fakeChild}
    $r=Invoke-GovernorNativeProbe -Operation OllamaInventory
    [pscustomobject]@{ok=$r.ok;output=$r.output;arguments=$fake.StartInfo.Arguments;shell=$fake.StartInfo.UseShellExecute;killed=$fake.Killed;disposed=$fake.Disposed}|ConvertTo-Json -Compress`);
  assert.equal(r.ok, true);
  assert.equal(r.output, 'NAME ID SIZE PROCESSOR UNTIL\n');
  assert.equal(r.arguments, 'ps');
  assert.equal(r.shell, false);
  assert.equal(r.killed, false);
  assert.equal(r.disposed, true);
});

test('actual native helper refuses nonzero and oversized output instead of inventing inventory', { skip: !windows }, () => {
  for (const [output, exit, reason] of [['bad', 2, 'NONZERO_EXIT'], ['x'.repeat(40000), 0, 'OUTPUT_LIMIT']]) {
    const r = run(`$outputText='${output}';$errorText=''\n${fakeChild}
      $fake.ExitCode=${exit};$r=Invoke-GovernorNativeProbe -Operation OllamaInventory
      [pscustomobject]@{ok=$r.ok;output=$r.output;reason=$r.reason;disposed=$fake.Disposed}|ConvertTo-Json -Compress`);
    assert.equal(r.ok, false);
    assert.equal(r.output, '');
    assert.equal(r.reason, reason);
    assert.equal(r.disposed, true);
  }
});

test('actual native timeout observes retained direct-child exit and never uses a caller PID', { skip: !windows }, () => {
  const r = run(`$outputText='';$errorText=''\n${fakeChild}
    $fake.HasExited=$false;$r=Invoke-GovernorNativeProbe -Operation OllamaInventory
    [pscustomobject]@{ok=$r.ok;reason=$r.reason;killed=$fake.Killed;exited=$fake.HasExited}|ConvertTo-Json -Compress`);
  assert.deepEqual(r, { ok: false, reason: 'PROBE_TIMEOUT', killed: true, exited: true });
});

test('failed child cleanup retains its restrictive hold and terminal custody classification', { skip: !windows }, () => {
  const r = run(`$outputText='';$errorText=''\n${fakeChild}
    $fake.HasExited=$false;$fake.CleanupFails=$true;$script:held=$false
    function Set-GovernorNativeCustodyHold {$script:held=$true}
    try { Invoke-GovernorNativeProbe -Operation OllamaInventory | Out-Null;throw 'fixture expected hold' }
    catch {[pscustomobject]@{reason=$_.Exception.Message;held=$script:held}|ConvertTo-Json -Compress}`);
  assert.equal(r.reason, 'GOVERNOR_NATIVE_CHILD_EXIT_UNPROVEN');
  assert.equal(r.held, true);
});

test('exit-query and cleanup API exceptions preserve the terminal custody hold', { skip: !windows }, () => {
  for (const mutate of [
    `$fake.PSObject.Properties.Remove('HasExited');$fake|Add-Member ScriptProperty HasExited {throw 'unreadable exit'}`,
    `$fake.HasExited=$false;$fake|Add-Member ScriptMethod WaitForExit {param($ms) throw 'wait failed'} -Force`,
  ]) {
    const r = run(`$outputText='';$errorText=''\n${fakeChild}\n${mutate}
      try {Invoke-GovernorNativeProbe -Operation OllamaInventory|Out-Null;throw 'fixture expected hold'}
      catch {[pscustomobject]@{reason=$_.Exception.Message;held=$script:held}|ConvertTo-Json -Compress}`);
    assert.equal(r.reason, 'GOVERNOR_NATIVE_CHILD_EXIT_UNPROVEN');
    assert.equal(r.held, true);
  }
});

test('actual inventory distinguishes known empty from failed and malformed observations', { skip: !windows }, () => {
  for (const [ok, output, known] of [[true, 'NAME ID SIZE PROCESSOR UNTIL', true],
    [false, '', false], [true, '', false], [true, 'garbage', false],
    [true, 'NAME ID SIZE PROCESSOR UNTIL\ninvalid-row', false]]) {
    const r = run(`$script:governorDependencyHealthy=$true
      function Invoke-GovernorNativeProbe { [pscustomobject]@{ok=$${ok};output='${output.replaceAll("'", "''")}'} }
      $models=@(Get-LoadedOllamaModels -OllamaExecutable 'C:\fixture\ollama.exe')
      [pscustomobject]@{known=$script:governorDependencyHealthy;count=$models.Count}|ConvertTo-Json -Compress`);
    assert.equal(r.known, known);
    assert.equal(r.count, 0);
  }
});

test('actual caretaker progress requires exact publisher birth, fresh time and real advancement, including GAMING', { skip: !windows }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'governor-progress-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'Documents', 'Stephanos-openclaw-workspace', 'vr'), { recursive: true });
  const setup = String.raw`
    $env:USERPROFILE='${root.replaceAll("'", "''")}'
    $powershellExecutable='C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe'
    $vrGovernorScript='C:\fixture\run-vr-resource-governor.ps1'
    $vrGovernorScriptPattern=[regex]::Escape($vrGovernorScript)
    $born=[DateTime]::UtcNow.AddMinutes(-2)
    $process=[pscustomobject]@{ProcessId=4242;ExecutablePath=$powershellExecutable;CreationDate=$born;CommandLine=('"'+$powershellExecutable+'" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "'+$vrGovernorScript+'" -Action Watch')}
    $state=[pscustomobject]@{schemaVersion='stephanos.vr-resource-governor.v1';governorVersion=3;phase='GAMING';active=$true;nativeProbeCustodyHeld=$false;publisherProcessId=4242;publisherStartedAtUtc=$born.ToString('o');updatedAtUtc=[DateTime]::UtcNow.ToString('o')}
    $file=Join-Path $env:USERPROFILE 'Documents\Stephanos-openclaw-workspace\vr\vr-resource-governor-current.json'
    function Publish-Fixture {[IO.File]::WriteAllText($file,($state|ConvertTo-Json -Compress))}
    Publish-Fixture
  `;
  const r = run(setup + String.raw`
    $fresh=Get-VrResourceGovernorProgress -Process $process
    $state.publisherProcessId=9999;Publish-Fixture;$foreign=Get-VrResourceGovernorProgress -Process $process
    $state.publisherProcessId=4242;$state.updatedAtUtc=[DateTime]::UtcNow.AddMinutes(-1).ToString('o');Publish-Fixture;$stale=Get-VrResourceGovernorProgress -Process $process
    $state.updatedAtUtc=[DateTime]::UtcNow.AddMinutes(1).ToString('o');Publish-Fixture;$future=Get-VrResourceGovernorProgress -Process $process
    $state.updatedAtUtc=[DateTime]::UtcNow.ToString('o');$state.nativeProbeCustodyHeld=$true;Publish-Fixture;$held=Get-VrResourceGovernorProgress -Process $process
    $state.nativeProbeCustodyHeld=$false;Publish-Fixture;$baseline=$state.updatedAtUtc
    function Get-VrResourceGovernorProcesses {$script:vrGovernorInventoryComplete=$true;return @($process)}
    $script:advance=$false
    function Start-Sleep {param($Milliseconds) if($script:advance){$state.updatedAtUtc=[DateTime]::UtcNow.ToString('o');Publish-Fixture}}
    $stalled=Wait-VrResourceGovernorProgress -Process $process -After $baseline
    $script:advance=$true;$advancing=Wait-VrResourceGovernorProgress -Process $process -After $baseline
    [pscustomobject]@{fresh=$fresh.fresh;foreign=$foreign.fresh;stale=$stale.fresh;future=$future.fresh;custody=$held.custodyHeld;stalled=$stalled;advancing=$advancing}|ConvertTo-Json -Compress`, [caretaker]);
  assert.deepEqual(r, { fresh: true, foreign: false, stale: false, future: false, custody: true, stalled: false, advancing: true });
});

test('actual restrictive hold persists even with no prior state and UNKNOWN never grants model permission', { skip: normalNativeSkip }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'governor-hold-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const r = run(String.raw`
    $stateRoot='${root.replaceAll("'", "''")}';$statePath=Join-Path $stateRoot 'state.json';$telemetryPath=Join-Path $stateRoot 'events.jsonl'
    $script:governorNativeProbeOwnedHold=$false
    Set-GovernorNativeCustodyHold
    $held=[IO.File]::ReadAllText($statePath)|ConvertFrom-Json
    # This fixture supplies explicit prior direct-child exclusion before testing
    # the separate UNKNOWN-permission writer; ordinary reconcile cannot do this.
    $script:governorNativeProbeExitProven=$true
    Set-GovernorNativeCustodyHold -Held $false
    $script:governorDependencyHealthy=$false;$lightweightModel='llama3.2:3b'
    function Append-TelemetryEvent {param($Payload)}
    $state=Write-GovernorState -Phase NORMAL -Active $false -ParkAllModels $false -ShouldParkHeavy $false -HeavyModelsAfter @() -ZeroLocalModelInvariant $true
    [pscustomobject]@{hold=$held.nativeProbeCustodyHeld;holdActive=$held.active;holdPhase=$held.phase;heavy=$state.heavyModelAllowed;local=$state.localModelAllowed;healthy=$state.evictionHealthy;zero=$state.zeroLocalModelInvariant;mode=$state.ollamaLoadMode}|ConvertTo-Json -Compress`);
  assert.deepEqual(r, { hold: true, holdActive: true, holdPhase: 'UNKNOWN', heavy: false,
    local: false, healthy: false, zero: false, mode: 'unknown' });
});

test('actual FORCE_OFF producer state preserves heavy provider selection while excluding background CPU', { skip: !windows }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'governor-force-off-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const state = run(String.raw`
    $stateRoot='${root.replaceAll("'", "''")}';$statePath=Join-Path $stateRoot 'state.json';$telemetryPath=Join-Path $stateRoot 'events.jsonl'
    $lightweightModel='llama3.2:3b'
    function Read-OverrideMode {return 'FORCE_OFF'}
    function Read-PrepareLease {return [pscustomobject]@{active=$false;processName='';profileName='';expiresAtUtc=''}}
    function Resolve-GamingProfile {param($Signal,$RequestedProcessName,$RequestedProfileName) return [pscustomobject]@{name='flat-game';processName='Starfield';parkAllModels=$false;lightweightOnly=$true;minFreeVramMiB=4096;cooldownSeconds=90}}
    function Get-GpuSnapshot {return [pscustomobject]@{available=$true;memoryFreeMiB=16384;memoryUsedMiB=0;memoryTotalMiB=16384;utilizationGpu=0}}
    function Resolve-OllamaExecutable {return 'C:\fixture\ollama.exe'}
    function Get-LoadedOllamaModels {param($OllamaExecutable) return @()}
    function Append-TelemetryEvent {param($Payload)}
    $signal=[pscustomobject]@{active=$true;flatGameActive=$true;airLinkActive=$false;realAirLinkActive=$false;virtualAirLinkTestActive=$false;gameProcessId=4242;gameProcessName='Starfield';gameExecutablePath='C:\fixture\Starfield.exe';parentProcessId=0;parentProcessName='';parentExecutablePath='';reason='flat-game-process-active'}
    $effective=Resolve-EffectiveState -Signal $signal -PriorState $null
    Invoke-Reconcile -Signal $signal -Effective $effective -PriorState $null|ConvertTo-Json -Compress -Depth 8
  `);
  assert.equal(state.phase, 'NORMAL');
  assert.equal(state.active, false);
  assert.equal(state.flatGameActive, true);
  assert.equal(state.overrideMode, 'FORCE_OFF');
  assert.equal(state.localModelAllowed, true);
  assert.equal(state.heavyModelAllowed, true);
  assert.equal(state.evictionHealthy, true);
  const permission = projectVrGovernorExecutionPermissionsV1(state);
  assert.equal(permission.localModelAllowed, true);
  assert.equal(permission.heavyModelAllowed, true);
  assert.equal(permission.localCpuAllowed, false);

  const fs = (await import('node:fs')).default;
  const { syncBuiltinESMExports } = await import('node:module');
  const { runOllamaProvider } = await import('../stephanos-server/services/llm/providers/ollamaProvider.js');
  const originalRead = fs.readFileSync, originalFetch = globalThis.fetch;
  let observedState = state;
  t.mock.method(fs, 'readFileSync', (path, ...args) => String(path).endsWith('vr-resource-governor-current.json')
    ? JSON.stringify(observedState) : originalRead(path, ...args));
  syncBuiltinESMExports();
  const posted = [];
  globalThis.fetch = async (url, options = {}) => {
    if (String(url).endsWith('/api/tags')) return { ok: true, status: 200,
      json: async () => ({ models: [{ name: 'qwen3.5:27b' }, { name: 'llama3.2:3b' }] }) };
    assert.equal(options.method, 'POST');
    const body = JSON.parse(options.body);posted.push(body.model);
    return { ok: true, status: 200, json: async () => ({ model: body.model, message: { content: 'operator model preserved' } }) };
  };
  try {
    const request = { model: 'qwen3.5:27b', messages: [{ role: 'user', content: 'Investigate architecture and root cause.' }] };
    const config = { baseURL: 'http://127.0.0.1:11434', ollamaLoadMode: 'performance', forceHeavyModel: true };
    const result = await runOllamaProvider(request, config);
    assert.equal(result.ok, true);
    assert.equal(result.model, 'qwen3.5:27b');
    assert.deepEqual(posted, ['qwen3.5:27b']);
    for (const denial of [{ nativeProbeCustodyHeld: true }, { dependencyObservationKnown: false }]) {
      observedState = { ...state, ...denial };
      assert.equal((await runOllamaProvider(request, config)).ok, false);
      assert.deepEqual(posted, ['qwen3.5:27b'], 'FORCE_OFF cannot override unresolved resource evidence');
    }
  } finally {
    globalThis.fetch = originalFetch;
    t.mock.restoreAll();
    syncBuiltinESMExports();
  }
});

test('inherited custody hold survives missing GPU and real VR without a probe or publication', { skip: !windows }, () => {
  const r = run(String.raw`
    $held=[pscustomobject]@{nativeProbeCustodyHeld=$true;phase='GAMING';active=$true}
    function Read-GovernorState {return $held}
    $script:probes=0;$script:writes=0
    function Get-GpuSnapshot {$script:probes++;return [pscustomobject]@{available=$false}}
    function Invoke-GovernorNativeProbe {$script:probes++;throw 'unexpected probe'}
    function Ensure-StateRoot {$script:writes++;throw 'unexpected publication'}
    $signal=[pscustomobject]@{realAirLinkActive=$true}
    $effective=[pscustomobject]@{active=$true;profile=[pscustomobject]@{parkAllModels=$true}}
    try {Invoke-Reconcile -Signal $signal -Effective $effective -PriorState $held|Out-Null;throw 'fixture expected hold'}catch{$reconcile=$_.Exception.Message}
    try {Write-GovernorState -Phase NORMAL|Out-Null;throw 'fixture expected hold'}catch{$publication=$_.Exception.Message}
    [pscustomobject]@{reconcile=$reconcile;publication=$publication;probes=$script:probes;writes=$script:writes;held=$held.nativeProbeCustodyHeld}|ConvertTo-Json -Compress`);
  assert.deepEqual(r, { reconcile: 'GOVERNOR_NATIVE_CHILD_EXIT_UNPROVEN',
    publication: 'GOVERNOR_NATIVE_CHILD_EXIT_UNPROVEN', probes: 0, writes: 0, held: true });
});

test('existing malformed state cannot become absent-state permission in either owner', { skip: !windows }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'governor-malformed-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'Documents', 'Stephanos-openclaw-workspace', 'vr'), { recursive: true });
  const r = run(String.raw`
    $env:USERPROFILE='${root.replaceAll("'", "''")}'
    $stateRoot=Join-Path $env:USERPROFILE 'Documents\Stephanos-openclaw-workspace\vr'
    $statePath=Join-Path $stateRoot 'vr-resource-governor-current.json'
    $script:governorNativeProbeOwnedHold=$false
    $missing=Get-VrResourceGovernorProgress -Process $null
    $results=@()
    foreach($content in @('{"nativeProbeCustodyHeld":tr','null','[]','42')) {
      [IO.File]::WriteAllText($statePath,$content)
      try {Set-GovernorNativeCustodyHold;throw 'fixture expected hold'}catch{$prelaunch=$_.Exception.Message}
      try {Invoke-Reconcile|Out-Null;throw 'fixture expected hold'}catch{$reconcile=$_.Exception.Message}
      try {Write-GovernorState -Phase NORMAL|Out-Null;throw 'fixture expected hold'}catch{$publication=$_.Exception.Message}
      $progress=Get-VrResourceGovernorProgress -Process $null
      $results+=,[pscustomobject]@{content=$content;prelaunch=$prelaunch;reconcile=$reconcile;publication=$publication;held=$progress.custodyHeld;readable=$progress.readable;unchanged=([IO.File]::ReadAllText($statePath) -ceq $content)}
    }
    [pscustomobject]@{missingHeld=$missing.custodyHeld;results=$results}|ConvertTo-Json -Compress -Depth 5`, [governor, caretaker]);
  assert.equal(r.missingHeld, false);
  for (const observation of r.results) {
    assert.deepEqual(observation, { content: observation.content, prelaunch: 'GOVERNOR_NATIVE_CHILD_EXIT_UNPROVEN',
      reconcile: 'GOVERNOR_NATIVE_CHILD_EXIT_UNPROVEN', publication: 'GOVERNOR_NATIVE_CHILD_EXIT_UNPROVEN',
      held: true, readable: false, unchanged: true });
  }
});

test('caretaker preserves a restrictive hold when a child appears between census and parent exit', { skip: normalNativeSkip }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'governor-child-race-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'Documents', 'Stephanos-openclaw-workspace', 'vr'), { recursive: true });
  const r = run(fixtureStatePaths(root) + String.raw`
    $powershellExecutable='C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe'
    $script:governorMutationOwner=[pscustomobject]@{acquired=$true;abandoned=$false}
    $born=[DateTime]::UtcNow.AddMinutes(-2);$process=[pscustomobject]@{ProcessId=4242;CreationDate=$born}
    function Get-VrResourceGovernorProcesses {$script:vrGovernorInventoryComplete=$true;return @($process)}
    $retained=[pscustomobject]@{Handle=1;StartTime=$born;Path=$powershellExecutable;Killed=$false}
    $retained|Add-Member ScriptMethod Kill {$this.Killed=$true}
    $retained|Add-Member ScriptMethod WaitForExit {param($ms) return $true}
    $retained|Add-Member ScriptMethod Dispose {}
    function Get-Process {[CmdletBinding()]param($Id) return $retained}
    $script:childQueries=0
    function Get-CimInstance {[CmdletBinding()]param($ClassName,$Filter) $script:childQueries++;if($script:childQueries -gt 1){[pscustomobject]@{Name='ollama.exe'}}}
    try {Stop-VerifiedVrResourceGovernor -Process $process;throw 'fixture expected hold'}
    catch {$reason=$_.Exception.Message}
    $file=Join-Path $env:USERPROFILE 'Documents\Stephanos-openclaw-workspace\vr\vr-resource-governor-current.json'
    $state=[IO.File]::ReadAllText($file)|ConvertFrom-Json
    [pscustomobject]@{reason=$reason;killed=$retained.Killed;held=$state.nativeProbeCustodyHeld;heavy=$state.heavyModelAllowed;local=$state.localModelAllowed}|ConvertTo-Json -Compress`, [caretaker]);
  assert.deepEqual(r, { reason: 'GOVERNOR_CHILD_CUSTODY_UNPROVEN', killed: true, held: true, heavy: false, local: false });
});

test('override permission requires a readable scalar object and preserves malformed evidence', { skip: !windows }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'governor-override-validation-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const schemaVersion = 'stephanos.gaming-resource-override.v1';
  const examples = [
    ...['AUTO', 'FORCE_ON', 'FORCE_OFF'].map(mode => ({ name: mode, raw: JSON.stringify({ schemaVersion, mode }), expected: mode })),
    ...[
      null, [], [{ schemaVersion, mode: 'FORCE_OFF' }], 42, 'FORCE_OFF', {},
      { schemaVersion: [schemaVersion], mode: 'FORCE_OFF' },
      { schemaVersion, mode: ['FORCE_OFF'] },
      { schemaVersion, mode: false },
      { schemaVersion: 'wrong', mode: 'FORCE_OFF' },
      { schemaVersion, mode: 'UNRECOGNIZED' },
    ].map((value, index) => ({ name: `invalid-${index}`, raw: JSON.stringify(value), expected: 'FORCE_ON' })),
    { name: 'truncated', raw: '{"schemaVersion":', expected: 'FORCE_ON' },
    { name: 'empty', raw: '', expected: 'FORCE_ON' },
    { name: 'oversized', raw: JSON.stringify({ schemaVersion, mode: 'FORCE_OFF', padding: 'x'.repeat(33000) }), expected: 'FORCE_ON' },
  ];
  const encoded = Buffer.from(JSON.stringify(examples)).toString('base64');
  const result = run(String.raw`
    $overridePath=Join-Path '${root.replaceAll("'", "''")}' 'override.json'
    $missing=Read-OverrideMode
    $cases=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encoded}'))|ConvertFrom-Json
    $rows=@()
    foreach($case in $cases){
      [IO.File]::WriteAllText($overridePath,[string]$case.raw)
      $mode=Read-OverrideMode
      $rows+=,[pscustomobject]@{name=$case.name;mode=$mode;unchanged=([IO.File]::ReadAllText($overridePath) -ceq [string]$case.raw)}
    }
    [IO.File]::Delete($overridePath)
    [void][IO.Directory]::CreateDirectory($overridePath)
    $directory=Read-OverrideMode
    [pscustomobject]@{missing=$missing;directory=$directory;rows=$rows}|ConvertTo-Json -Compress -Depth 5
  `);
  assert.equal(result.missing, 'AUTO');
  assert.equal(result.directory, 'FORCE_ON');
  assert.equal(result.rows.length, examples.length);
  for (let i = 0; i < examples.length; i++) {
    assert.deepEqual(result.rows[i], { name: examples[i].name, mode: examples[i].expected, unchanged: true });
  }
});

test('prepare leases round-trip through the real writer and reject expired, unbounded or wrong-typed authority', { skip: !windows }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'governor-lease-validation-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const now = Date.now();
  const good = { schemaVersion: 'stephanos.gaming-resource-prepare.v1', active: true,
    processName: 'Starfield', profileName: 'heavy-game-maximum',
    createdAtUtc: new Date(now - 10000).toISOString(), expiresAtUtc: new Date(now + 50000).toISOString() };
  const invalid = [
    null, [], [good], {}, { ...good, schemaVersion: [good.schemaVersion] },
    { ...good, active: [true] }, { ...good, active: 'true' }, { ...good, active: false },
    { ...good, processName: ['Starfield'] }, { ...good, processName: ' ' },
    { ...good, profileName: ['heavy-game-maximum'] },
    { ...good, createdAtUtc: [good.createdAtUtc] }, { ...good, expiresAtUtc: [good.expiresAtUtc] },
    { ...good, createdAtUtc: now }, { ...good, expiresAtUtc: {} },
    { ...good, createdAtUtc: 'not-a-date' },
    { ...good, createdAtUtc: new Date(now + 30000).toISOString(), expiresAtUtc: new Date(now + 60000).toISOString() },
    { ...good, createdAtUtc: new Date(now - 180000).toISOString(), expiresAtUtc: new Date(now - 60000).toISOString() },
    { ...good, expiresAtUtc: new Date(now + 180000).toISOString() },
    { ...good, expiresAtUtc: new Date(now - 20000).toISOString() },
  ];
  const examples = [
    { name: 'valid-utc', raw: JSON.stringify(good), active: true },
    { name: 'valid-offset', raw: JSON.stringify({ ...good,
      createdAtUtc: good.createdAtUtc.replace('Z', '+00:00'),
      expiresAtUtc: good.expiresAtUtc.replace('Z', '+00:00') }), active: true },
    ...invalid.map((value, index) => ({ name: `invalid-${index}`, raw: JSON.stringify(value), active: false })),
    { name: 'truncated', raw: '{"active":', active: false },
  ];
  const encoded = Buffer.from(JSON.stringify(examples)).toString('base64');
  const result = run(String.raw`
    $stateRoot='${root.replaceAll("'", "''")}';$preparePath=Join-Path $stateRoot 'prepare.json'
    $missing=Read-PrepareLease
    $written=Write-PrepareLease -RequestedProcessName Starfield -RequestedProfileName heavy-game-maximum
    $roundTrip=Read-PrepareLease
    $created=[DateTimeOffset]::Parse([string]$written.createdAtUtc)
    $expires=[DateTimeOffset]::Parse([string]$written.expiresAtUtc)
    $cases=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encoded}'))|ConvertFrom-Json
    $rows=@()
    foreach($case in $cases){
      [IO.File]::WriteAllText($preparePath,[string]$case.raw)
      $lease=Read-PrepareLease
      $present=Test-Path -LiteralPath $preparePath
      $unchanged=$false
      if($present){$unchanged=([IO.File]::ReadAllText($preparePath) -ceq [string]$case.raw)}
      $rows+=,[pscustomobject]@{name=$case.name;active=$lease.active;present=$present;unchanged=$unchanged;processName=$lease.processName;profileName=$lease.profileName}
    }
    [pscustomobject]@{missing=$missing.active;roundTrip=$roundTrip.active;processName=$roundTrip.processName;profileName=$roundTrip.profileName;durationSeconds=($expires-$created).TotalSeconds;rows=$rows}|ConvertTo-Json -Compress -Depth 5
  `);
  assert.equal(result.missing, false);
  assert.equal(result.roundTrip, true);
  assert.equal(result.processName, 'Starfield');
  assert.equal(result.profileName, 'heavy-game-maximum');
  assert.equal(result.durationSeconds, 120);
  assert.equal(result.rows.length, examples.length);
  for (let i = 0; i < examples.length; i++) {
    const sample = examples[i];
    assert.deepEqual(result.rows[i], { name: sample.name, active: sample.active,
      present: sample.active, unchanged: sample.active,
      processName: sample.active ? 'Starfield' : '', profileName: sample.active ? 'heavy-game-maximum' : '' });
  }
});

test('typed governor state preserves held-attempt fields and never normalizes malformed permission into authority', { skip: !windows }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'governor-state-validation-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const held = { schemaVersion: 'stephanos.vr-resource-governor.v1', governorVersion: 3,
    phase: 'NORMAL', active: false, localModelAllowed: false, heavyModelAllowed: false,
    nativeProbeCustodyHeld: true, dependencyObservationKnown: false,
    nativeProbeAttempt: { schemaVersion: 'stephanos.governor-probe-attempt.v1',
      attemptId: 'a'.repeat(32), operation: 'OllamaInventory',
      commandSha256: '1'.repeat(64),
      phase: 'PREPARING', ownerProcessId: 4242, ownerCreationFileTime: 0,
      machineHash: 'UNOBSERVED', bootIdentifier: 'UNOBSERVED', preparedAtUtc: '2026-01-01T00:00:00.0000000Z' } };
  const minimal = { phase: 'NORMAL', active: false, localModelAllowed: true };
  const invalid = [null, [], [minimal], {}, { phase: 'NORMAL' },
    { active: false, localModelAllowed: true }, { phase: 'NORMAL', localModelAllowed: true },
    { phase: 'NORMAL', active: false }, { ...minimal, phase: ['NORMAL'] },
    { ...minimal, active: 'false' }, { ...minimal, active: [false] },
    { ...minimal, localModelAllowed: 'true' }, { ...minimal, localModelAllowed: [true] },
    { ...minimal, localModelAllowed: null }, { ...held, active: null }];
  const encodedHeld = Buffer.from(JSON.stringify(held)).toString('base64');
  const encodedInvalid = Buffer.from(JSON.stringify(invalid.map(value => JSON.stringify(value)))).toString('base64');
  const result = run(String.raw`
    $stateRoot='${root.replaceAll("'", "''")}';$statePath=Join-Path $stateRoot 'state.json'
    $CooldownSeconds=90;$ReleaseGraceSeconds=45;$script:governorNativeProbeOwnedHold=$false
    $missing=Read-GovernorState
    $original=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encodedHeld}'))
    [IO.File]::WriteAllText($statePath,$original)
    $held=Read-GovernorState
    $custodyReason='';try{Assert-GovernorNativeCustodyUnheld}catch{$custodyReason=$_.Exception.Message}
    $heldUnchanged=([IO.File]::ReadAllText($statePath) -ceq $original)
    $cases=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encodedInvalid}'))|ConvertFrom-Json
    $rows=@()
    foreach($content in $cases){
      [IO.File]::WriteAllText($statePath,[string]$content)
      $readReason='';$holdReason='';$reconcileReason='';$publicationReason=''
      try{$null=Read-GovernorState}catch{$readReason=$_.Exception.Message}
      try{Set-GovernorNativeCustodyHold}catch{$holdReason=$_.Exception.Message}
      try{$null=Invoke-Reconcile}catch{$reconcileReason=$_.Exception.Message}
      try{$null=Write-GovernorState -Phase NORMAL}catch{$publicationReason=$_.Exception.Message}
      $rows+=,[pscustomobject]@{read=$readReason;hold=$holdReason;reconcile=$reconcileReason;publication=$publicationReason;unchanged=([IO.File]::ReadAllText($statePath) -ceq [string]$content)}
    }
    [pscustomobject]@{missing=($null -eq $missing);held=$held.nativeProbeCustodyHeld;localAllowed=$held.localModelAllowed;active=$held.active;phase=$held.phase;attempt=$held.nativeProbeAttempt;custodyReason=$custodyReason;heldUnchanged=$heldUnchanged;rows=$rows}|ConvertTo-Json -Compress -Depth 8
  `);
  assert.equal(result.missing, true);
  assert.equal(result.held, true);
  assert.equal(result.localAllowed, false);
  assert.equal(result.active, false);
  assert.equal(result.phase, 'NORMAL');
  assert.deepEqual(result.attempt, held.nativeProbeAttempt);
  assert.equal(result.custodyReason, 'GOVERNOR_NATIVE_CHILD_EXIT_UNPROVEN');
  assert.equal(result.heldUnchanged, true);
  assert.equal(result.rows.length, invalid.length);
  for (const row of result.rows) {
    assert.deepEqual(row, { read: 'GOVERNOR_NATIVE_CHILD_EXIT_UNPROVEN', hold: 'GOVERNOR_NATIVE_CHILD_EXIT_UNPROVEN',
      reconcile: 'GOVERNOR_NATIVE_CHILD_EXIT_UNPROVEN', publication: 'GOVERNOR_NATIVE_CHILD_EXIT_UNPROVEN', unchanged: true });
  }
});

const realSharingReader = String.raw`
Add-Type -TypeDefinition @'
using System;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
public static class GovernorSharingReaderFixture {
    public static string Captured;
    public static Task Hold(string path, int milliseconds) {
        var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read);
        Captured = File.ReadAllText(path);
        return Task.Run(() => { try { Thread.Sleep(milliseconds); } finally { stream.Dispose(); } });
    }
}
'@
function Read-FixtureIOExceptionCode {
    param($Failure)
    $cause=$Failure.Exception
    for($depth=0;$depth -lt 8 -and $null -ne $cause -and $cause -isnot [IO.IOException];$depth++){$cause=$cause.InnerException}
    if($cause -is [IO.IOException]){return ($cause.HResult -band 65535)}
    return -1
}
`;

test('real concurrent readers cannot strand short BOUND writes and persistent readers preserve PREPARING custody', { skip: !windows }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'governor-sharing-bind-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const result = run(realSharingReader + String.raw`
    $stateRoot='${root.replaceAll("'", "''")}';$statePath=Join-Path $stateRoot 'private-state.json'
    $CooldownSeconds=90;$ReleaseGraceSeconds=45
    if(Test-Path Function:\Start-Sleep){throw 'FIXTURE_SLEEP_OVERRIDE_UNEXPECTED'}
    $script:governorMutationOwner=Enter-GovernorMutationOwner
    if(-not $script:governorMutationOwner.acquired){throw 'PRIVATE_FIXTURE_OWNER_UNAVAILABLE'}
    $script:fixtureReader=$null;$script:fixtureReaderMode='';$script:fixtureCapturedPreparing=$null;$script:fixtureReleasedAfterRetry=$false
    # This IO fixture substitutes epoch observations only. It does not grant
    # native qualification, run a governor probe or access production state.
    function Get-GovernorNativeEpochV1 {
      $script:fixtureReader=[IO.FileStream]::new($statePath,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
      $script:fixtureCapturedPreparing=[IO.File]::ReadAllText($statePath)
      [pscustomobject]@{machineHash=('a'*64);bootIdentifier=('b'*32);ownerProcessId=$PID;ownerCreationFileTime=([Diagnostics.Process]::GetCurrentProcess().StartTime.ToUniversalTime().ToFileTimeUtc())}
    }
    # Only the fixture observes the actual production writer's first retry.
    # Release the short-lived reader then, rather than depend on Task.Run timing.
    # A persistent reader remains physically open until the write returns/refuses.
    function Start-Sleep {
      param([int]$Milliseconds)
      if($script:fixtureReaderMode -eq 'short' -and $null -ne $script:fixtureReader){
        # Keep the exact writer call-stack witness without starting a
        # Where-Object pipeline on the first time-critical sharing retry.
        foreach($frame in @(Get-PSCallStack)){
          if($frame.Command -eq 'Write-GovernorOwnedStateJsonV1'){
            if(-not $script:fixtureReader.CanRead){throw 'FIXTURE_READER_NOT_LIVE_AT_RETRY'}
            $script:fixtureFirstRetryAtMs=$script:governorNativeClock.Elapsed.TotalMilliseconds
            $script:fixtureReader.Dispose();$script:fixtureReader=$null;$script:fixtureReleasedAfterRetry=$true
            $script:fixtureReaderReleaseAtMs=$script:governorNativeClock.Elapsed.TotalMilliseconds
            break
          }
        }
      }
      # Still a real OS sleep for the exact production-requested duration.
      [Threading.Thread]::Sleep($Milliseconds)
    }
    $rows=@()
    try {
      # Warm the native sharing exception and PowerShell/.NET dispatch on a
      # separate file in this test-owned temporary root, before any timed
      # positive or negative observation. No retry or production change.
      $warmPath=Join-Path $stateRoot 'private-sharing-warmup.json'
      $warmBytes='fixture sharing warmup'
      [IO.File]::WriteAllText($warmPath,$warmBytes,[Text.UTF8Encoding]::new($false))
      $warmReader=[IO.FileStream]::new($warmPath,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
      try{
        $warmCode=-1
        try{[IO.File]::WriteAllText($warmPath,'fixture competing write',[Text.UTF8Encoding]::new($false))}
        catch{$warmCode=Read-FixtureIOExceptionCode $_}
        if($warmCode -ne 32){throw 'FIXTURE_SHARING_WARMUP_UNPROVEN'}
      }finally{$warmReader.Dispose()}
      if([IO.File]::ReadAllText($warmPath) -cne $warmBytes){throw 'FIXTURE_SHARING_WARMUP_CHANGED'}
      $null=@(Get-PSCallStack)
      [Threading.Thread]::Sleep(1)
      foreach($mode in @('short','persistent')){
        $script:fixtureReaderMode=$mode;$script:fixtureReader=$null;$script:fixtureCapturedPreparing=$null;$script:fixtureReleasedAfterRetry=$false
        $script:fixtureFirstRetryAtMs=-1.0;$script:fixtureReaderReleaseAtMs=-1.0
        $script:governorNativeProbeOwnedHold=$false;$script:governorNativeAttemptDigest=''
        $initial=[pscustomobject]@{schemaVersion='stephanos.vr-resource-governor.v1';governorVersion=3;phase='NORMAL';active=$false;localModelAllowed=$true;heavyModelAllowed=$true;nativeProbeCustodyHeld=$false}
        [IO.File]::WriteAllText($statePath,($initial|ConvertTo-Json),[Text.UTF8Encoding]::new($false))
        $script:governorNativeClock=[Diagnostics.Stopwatch]::StartNew()
        $completed=$false;$code=-1
        try{
          try{Set-GovernorNativeCustodyHold -Held $true -Operation OllamaInventory -CommandSha256 ('c'*64);$completed=$true}catch{$code=Read-FixtureIOExceptionCode $_}
          $elapsed=$script:governorNativeClock.Elapsed.TotalMilliseconds
        }finally{if($null -ne $script:fixtureReader){$script:fixtureReader.Dispose();$script:fixtureReader=$null}}
        $bytes=[IO.File]::ReadAllText($statePath);$after=$bytes|ConvertFrom-Json
        $rows+=,[pscustomobject]@{mode=$mode;releasedAfterRetry=$script:fixtureReleasedAfterRetry;completed=$completed;code=$code;elapsedMs=$elapsed;firstRetryCycleElapsedMs=$script:fixtureFirstRetryAtMs;readerReleaseCycleElapsedMs=$script:fixtureReaderReleaseAtMs;phase=$after.nativeProbeAttempt.phase;held=$after.nativeProbeCustodyHeld;localAllowed=$after.localModelAllowed;heavyAllowed=$after.heavyModelAllowed;owned=$script:governorNativeProbeOwnedHold;originalPreparingPreserved=($bytes -ceq $script:fixtureCapturedPreparing)}
      }
    } finally {
      try{
        if($null -ne $script:fixtureReader){$script:fixtureReader.Dispose();$script:fixtureReader=$null}
        Remove-Item -Path Function:\Start-Sleep -Force
        if(Test-Path Function:\Start-Sleep){throw 'FIXTURE_SLEEP_OVERRIDE_NOT_REMOVED'}
      }finally{Exit-GovernorMutationOwner -Owner $script:governorMutationOwner}
    }
    ConvertTo-Json -InputObject $rows -Depth 5 -Compress
  `, isolatedMutexSources());
  const [short, persistent] = result;
  assert.equal(short.completed, true, JSON.stringify(short));
  assert.equal(short.releasedAfterRetry, true, 'short reader released only after observed production writer retry');
  assert.equal(short.phase, 'BOUND');
  assert.equal(short.owned, true);
  assert.equal(persistent.completed, false, JSON.stringify(persistent));
  assert.equal(persistent.releasedAfterRetry, false, 'persistent reader remains held throughout write attempts');
  assert.equal(persistent.code, 32);
  assert.equal(persistent.phase, 'PREPARING');
  assert.equal(persistent.owned, false);
  assert.equal(persistent.originalPreparingPreserved, true);
  assert.ok(persistent.elapsedMs < 550, JSON.stringify(persistent));
  for (const row of result) {
    assert.equal(row.held, true);
    assert.equal(row.localAllowed, false);
    assert.equal(row.heavyAllowed, false);
  }
});

test('state write retries preserve the original cycle deadline, refuse other IO errors and retain mandatory first writes', { skip: !windows }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'governor-sharing-budget-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const result = run(realSharingReader + String.raw`
    $stateRoot='${root.replaceAll("'", "''")}';$statePath=Join-Path $stateRoot 'private-state.json'
    $script:governorMutationOwner=Enter-GovernorMutationOwner
    if(-not $script:governorMutationOwner.acquired){throw 'PRIVATE_FIXTURE_OWNER_UNAVAILABLE'}
    $script:sleeps=0
    function Start-Sleep {param($Milliseconds) $script:sleeps++;Microsoft.PowerShell.Utility\Start-Sleep -Milliseconds $Milliseconds}
    $rows=@()
    try {
      foreach($mode in @('expired','expires-during-wait','no-cycle')){
        [IO.File]::WriteAllText($statePath,'original')
        $reader=[GovernorSharingReaderFixture]::Hold($statePath,600)
        $script:sleeps=0
        # Deterministic clock fault injection checks the existing cycle boundary;
        # sharing itself is an actual Windows handle, not a mocked IO failure.
        $script:governorNativeClock=if($mode -ceq 'no-cycle'){$null}else{[pscustomobject]@{Elapsed=[pscustomobject]@{TotalMilliseconds=if($mode -ceq 'expired'){5001.0}else{4995.0}}}}
        function Start-Sleep {param($Milliseconds)
          $script:sleeps++
          Microsoft.PowerShell.Utility\Start-Sleep -Milliseconds $Milliseconds
          if($null -ne $script:governorNativeClock){$script:governorNativeClock.Elapsed.TotalMilliseconds=5001.0}
        }
        $clock=[Diagnostics.Stopwatch]::StartNew();$code=-1;$completed=$false
        try{Write-GovernorOwnedStateJsonV1 -Json 'replacement';$completed=$true}catch{$code=Read-FixtureIOExceptionCode $_}
        $elapsed=$clock.Elapsed.TotalMilliseconds
        [void]$reader.Wait(2000)
        $rows+=,[pscustomobject]@{mode=$mode;completed=$completed;code=$code;sleeps=$script:sleeps;elapsedMs=$elapsed;unchanged=([IO.File]::ReadAllText($statePath) -ceq 'original')}
      }
      $script:governorNativeClock=[pscustomobject]@{Elapsed=[pscustomobject]@{TotalMilliseconds=5001.0}}
      $script:sleeps=0
      Write-GovernorOwnedStateJsonV1 -Json 'mandatory-restrictive-cleanup'
      $mandatory=([IO.File]::ReadAllText($statePath) -ceq 'mandatory-restrictive-cleanup')
      $script:governorNativeClock=$null
      [IO.File]::SetAttributes($statePath,[IO.FileAttributes]::ReadOnly)
      $denied=$false;$script:sleeps=0
      try{Write-GovernorOwnedStateJsonV1 -Json 'must-not-write'}catch{$denied=$true}
      finally{[IO.File]::SetAttributes($statePath,[IO.FileAttributes]::Normal)}
      $nonSharingSleeps=$script:sleeps
      $nonSharingUnchanged=([IO.File]::ReadAllText($statePath) -ceq 'mandatory-restrictive-cleanup')
      $savedOwner=$script:governorMutationOwner;$script:governorMutationOwner=$null;$ownerDenied=''
      try{Write-GovernorOwnedStateJsonV1 -Json 'must-not-write'}catch{$ownerDenied=$_.Exception.Message}
      finally{$script:governorMutationOwner=$savedOwner}
      [pscustomobject]@{rows=$rows;mandatory=$mandatory;nonSharingDenied=$denied;nonSharingSleeps=$nonSharingSleeps;nonSharingUnchanged=$nonSharingUnchanged;ownerDenied=$ownerDenied}|ConvertTo-Json -Compress -Depth 5
    } finally {Exit-GovernorMutationOwner -Owner $script:governorMutationOwner}
  `, isolatedMutexSources());
  for (const row of result.rows) {
    assert.equal(row.completed, false, row.mode);
    assert.equal(row.code, 32, row.mode);
    assert.equal(row.unchanged, true, row.mode);
    assert.ok(row.elapsedMs < 550, JSON.stringify(row));
  }
  assert.equal(result.rows[0].sleeps, 0);
  assert.equal(result.rows[1].sleeps, 1);
  assert.ok(result.rows[2].sleeps > 0);
  assert.equal(result.mandatory, true);
  assert.equal(result.nonSharingDenied, true);
  assert.equal(result.nonSharingSleeps, 0);
  assert.equal(result.nonSharingUnchanged, true);
  assert.equal(result.ownerDenied, 'GOVERNOR_MUTATION_OWNER_UNPROVEN');
});


test('publisher-qualified Ollama 0.40.21 pin admits exactly the three known digests', {skip:!windows},()=>{
  const match=governor.match(/if\(\$pin\.hash -cnotin @(\([^\r\n]+\))\)\{throw 'GOVERNOR_RECOVERY_IDENTITY_UNPROVEN'\}/);
  assert.ok(match,'exact recovery predicate must exist');
  const predicate="$pin.hash -cnotin @"+match[1];
  const result=run(String.raw`
    $values=@('4ccefcbfecc50fb6526471adabbc20869dd614e29e351120b15083cb174b0b8a','61bb47664837c91af44e6bb0a9d3237e89ae9d87ed20ecdccf53284125db74b0','38f6f442525d79d538e2902a2c879de299ca055c7d586d59eb5f8c26473de73e','38f6f442525d79d538e2902a2c879de299ca055c7d586d59eb5f8c26473de73f','FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF','')
    $out=@(); foreach($value in $values){$pin=[pscustomobject]@{hash=$value};$out+=(-not (`+predicate+String.raw`))}
    ConvertTo-Json -InputObject $out -Compress
  `);
  assert.deepEqual(result,[true,true,true,false,false,false]);
});

// These cases import only the committed function definitions. The fake API
// supplies read-only process metadata; lifecycle, recovery and mutation calls
// are fatal fixture errors. The last case reads this PowerShell process under
// the real normal token and never launches a production entry point.
const opaqueCensusNoEffects = String.raw`
  function Start-Process {throw 'CENSUS_FIXTURE_FORBIDS_START'}
  function Stop-Process {throw 'CENSUS_FIXTURE_FORBIDS_STOP'}
  function Invoke-GovernorNativeProbe {throw 'CENSUS_FIXTURE_FORBIDS_PROBE'}
  function Invoke-GovernorHeldProbeRecoveryV1 {throw 'CENSUS_FIXTURE_FORBIDS_RECOVERY'}
  function Write-GovernorState {throw 'CENSUS_FIXTURE_FORBIDS_STATE_WRITE'}
  function Enter-GovernorMutationOwner {throw 'CENSUS_FIXTURE_FORBIDS_MUTATION_OWNER'}
`;
const opaqueCensusFixture = String.raw`
  class OpaqueGovernorCensusFixture {
    static [string]$Mode
    static [string]$Image
    static [string]$Command
    static [long]$Birth
    static [double]$Elapsed
    static [int]$Opened
    static [int]$Closed
    static [int]$Reads
    static [int]$Metadata
    static [int]$PidReads
    static [int]$Waits
    static [void] Retained([IntPtr]$handle) {
      if($handle -ne [IntPtr]77){throw 'CENSUS_FIXTURE_WRONG_HANDLE'}
    }
    static [IntPtr] OpenProcess([uint32]$access,[bool]$inherit,[uint32]$processId) {
      if($access -ne 0x101000 -or $inherit -or $processId -ne 42){throw 'CENSUS_FIXTURE_WRONG_OPEN'}
      [OpaqueGovernorCensusFixture]::Opened++
      if([OpaqueGovernorCensusFixture]::Mode -ceq 'denied'){return [IntPtr]::Zero}
      if([OpaqueGovernorCensusFixture]::Mode -ceq 'invalid-handle'){return [IntPtr](-1)}
      return [IntPtr]77
    }
    static [uint32] GetProcessId([IntPtr]$handle) {
      [OpaqueGovernorCensusFixture]::Retained($handle)
      [OpaqueGovernorCensusFixture]::PidReads++
      if([OpaqueGovernorCensusFixture]::Mode -ceq 'wrong-pid' -or
         ([OpaqueGovernorCensusFixture]::Mode -ceq 'pid-drift' -and [OpaqueGovernorCensusFixture]::Reads -gt 0)){return 43}
      return 42
    }
    static [uint32] WaitForSingleObject([IntPtr]$handle,[uint32]$milliseconds) {
      [OpaqueGovernorCensusFixture]::Retained($handle)
      if($milliseconds -ne 0){throw 'CENSUS_FIXTURE_UNBOUNDED_WAIT'}
      [OpaqueGovernorCensusFixture]::Waits++
      if([OpaqueGovernorCensusFixture]::Mode -ceq 'wait-unknown'){return [uint32]::MaxValue}
      if([OpaqueGovernorCensusFixture]::Mode -ceq 'wait-abandoned'){return 128}
      if([OpaqueGovernorCensusFixture]::Mode -ceq 'exited' -or
         ([OpaqueGovernorCensusFixture]::Mode -ceq 'exit-after-first-read' -and [OpaqueGovernorCensusFixture]::Reads -ge 1) -or
         ([OpaqueGovernorCensusFixture]::Mode -ceq 'exit-after-second-read' -and [OpaqueGovernorCensusFixture]::Reads -ge 2)){return 0}
      return 258
    }
    static [bool] GetProcessTimes([IntPtr]$handle,[ref]$birth,[ref]$exitTime,[ref]$kernel,[ref]$user) {
      [OpaqueGovernorCensusFixture]::Retained($handle)
      [OpaqueGovernorCensusFixture]::Metadata++
      $birth.Value=[OpaqueGovernorCensusFixture]::Birth
      $exitTime.Value=[long]0
      if([OpaqueGovernorCensusFixture]::Mode -ceq 'live-undefined-exit-time'){$exitTime.Value=[long]123456789}
      if([OpaqueGovernorCensusFixture]::Mode -ceq 'wrong-birth'){$birth.Value=[long]([OpaqueGovernorCensusFixture]::Birth+10)}
      if([OpaqueGovernorCensusFixture]::Mode -ceq 'birth-drift-within-microsecond' -and [OpaqueGovernorCensusFixture]::Metadata -gt 1){$birth.Value=[long]([OpaqueGovernorCensusFixture]::Birth+1)}
      return [OpaqueGovernorCensusFixture]::Mode -cne 'times-unreadable'
    }
    static [bool] QueryFullProcessImageNameW([IntPtr]$handle,[uint32]$flags,[Text.StringBuilder]$image,[ref]$size) {
      [OpaqueGovernorCensusFixture]::Retained($handle)
      if($flags -ne 0 -or $size.Value -ne 1024){throw 'CENSUS_FIXTURE_WRONG_IMAGE_QUERY'}
      $value=[OpaqueGovernorCensusFixture]::Image
      if([OpaqueGovernorCensusFixture]::Mode -ceq 'foreign-image' -or
         ([OpaqueGovernorCensusFixture]::Mode -ceq 'image-drift' -and [OpaqueGovernorCensusFixture]::Reads -gt 0)){$value='C:\other\powershell.exe'}
      [void]$image.Append($value);$size.Value=[uint32]$value.Length
      if([OpaqueGovernorCensusFixture]::Mode -ceq 'image-size-mismatch'){$size.Value=[uint32]($value.Length-1)}
      if([OpaqueGovernorCensusFixture]::Mode -ceq 'image-size-limit'){$size.Value=[uint32]1024}
      if([OpaqueGovernorCensusFixture]::Mode -ceq 'late-image'){[OpaqueGovernorCensusFixture]::Elapsed=5000.01}
      return [OpaqueGovernorCensusFixture]::Mode -cne 'image-unreadable'
    }
    static [bool] CloseHandle([IntPtr]$handle) {
      [OpaqueGovernorCensusFixture]::Retained($handle)
      [OpaqueGovernorCensusFixture]::Closed++
      if([OpaqueGovernorCensusFixture]::Mode -ceq 'late-close'){[OpaqueGovernorCensusFixture]::Elapsed=5000.01}
      return [OpaqueGovernorCensusFixture]::Mode -cne 'close-failed'
    }
  }
  function Get-GovernorNativeMetadataApiV1 {return [OpaqueGovernorCensusFixture]}
  function Read-GovernorNativeCommandV1 {
    param([IntPtr]$Handle)
    [OpaqueGovernorCensusFixture]::Retained($Handle)
    [OpaqueGovernorCensusFixture]::Reads++
    $mode=[OpaqueGovernorCensusFixture]::Mode
    if($mode -ceq 'command-unreadable'){throw 'CENSUS_FIXTURE_COMMAND_UNREADABLE'}
    if($mode -ceq 'command-not-string'){return [pscustomobject]@{command='unproven'}}
    if($mode -ceq 'command-empty'){return ' '}
    if($mode -ceq 'command-nul'){return ('command'+[char]0+'tail')}
    if($mode -ceq 'command-oversized'){return ('x'*32761)}
    if($mode -ceq 'command-drift' -and [OpaqueGovernorCensusFixture]::Reads -gt 1){return 'changed command'}
    if($mode -ceq 'late-first-read' -or ($mode -ceq 'late-second-read' -and [OpaqueGovernorCensusFixture]::Reads -gt 1)){[OpaqueGovernorCensusFixture]::Elapsed=5000.01}
    return [OpaqueGovernorCensusFixture]::Command
  }
  function Reset-OpaqueCensusFixture {
    param([string]$Mode='valid')
    [OpaqueGovernorCensusFixture]::Mode=$Mode
    [OpaqueGovernorCensusFixture]::Image='C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe'
    [OpaqueGovernorCensusFixture]::Command='powershell.exe -NoProfile -Command fixture'
    [OpaqueGovernorCensusFixture]::Birth=$script:cimFixtureBirth.ToFileTimeUtc()+7
    [OpaqueGovernorCensusFixture]::Elapsed=0.0
    [OpaqueGovernorCensusFixture]::Opened=0;[OpaqueGovernorCensusFixture]::Closed=0
    [OpaqueGovernorCensusFixture]::Reads=0;[OpaqueGovernorCensusFixture]::Metadata=0
    [OpaqueGovernorCensusFixture]::PidReads=0;[OpaqueGovernorCensusFixture]::Waits=0
  }
  function New-OpaqueCensusObservation {
    $elapsed=[pscustomobject]@{}
    $elapsed|Add-Member ScriptProperty TotalMilliseconds {[OpaqueGovernorCensusFixture]::Elapsed}
    return [pscustomobject]@{clock=[pscustomobject]@{Elapsed=$elapsed};lastElapsed=0.0}
  }
  function New-OpaqueCensusRow {
    return [pscustomobject]@{ProcessId=[uint32]42;Name='powershell.exe';CreationDate=$script:cimFixtureBirth;ExecutablePath=$null;CommandLine=$null}
  }
  $script:cimFixtureBirth=([DateTime]::new(2025,1,1,0,0,0,[DateTimeKind]::Utc)).AddTicks(1234560)
`;

test('opaque PowerShell census uses finite invocation-local clocks and the exact five-second boundary', {skip:!windows},()=>{
  const result=run(opaqueCensusNoEffects+String.raw`
    $script:governorRecoveryLastElapsed=4999.0
    $results=@()
    foreach($mode in @('zero','boundary','late','backwards','negative','nan','infinity','string','invalid-last','negative-last')){
      $observation=[pscustomobject]@{clock=[pscustomobject]@{Elapsed=[pscustomobject]@{TotalMilliseconds=0.0}};lastElapsed=0.0}
      switch($mode){
        'boundary'{$observation.clock.Elapsed.TotalMilliseconds=5000.0}
        'late'{$observation.clock.Elapsed.TotalMilliseconds=5000.01}
        'backwards'{$observation.clock.Elapsed.TotalMilliseconds=1.0;$observation.lastElapsed=2.0}
        'negative'{$observation.clock.Elapsed.TotalMilliseconds=-0.01}
        'nan'{$observation.clock.Elapsed.TotalMilliseconds=[double]::NaN}
        'infinity'{$observation.clock.Elapsed.TotalMilliseconds=[double]::PositiveInfinity}
        'string'{$observation.clock.Elapsed.TotalMilliseconds='1.0'}
        'invalid-last'{$observation.lastElapsed=[double]::NaN}
        'negative-last'{$observation.lastElapsed=-1.0}
      }
      $accepted=$true;$reason=''
      try{Assert-GovernorCensusDeadlineV1 $observation}catch{$accepted=$false;$reason=$_.Exception.Message}
      $results+=,[pscustomobject]@{mode=$mode;accepted=$accepted;reason=$reason}
    }
    $first=[pscustomobject]@{clock=[pscustomobject]@{Elapsed=[pscustomobject]@{TotalMilliseconds=4000.0}};lastElapsed=0.0}
    $second=[pscustomobject]@{clock=[pscustomobject]@{Elapsed=[pscustomobject]@{TotalMilliseconds=1.0}};lastElapsed=0.0}
    Assert-GovernorCensusDeadlineV1 $first;Assert-GovernorCensusDeadlineV1 $second
    [pscustomobject]@{rows=$results;first=$first.lastElapsed;second=$second.lastElapsed;recovery=$script:governorRecoveryLastElapsed}|ConvertTo-Json -Depth 5 -Compress
  `);
  assert.equal(result.rows.length,10);
  for(const row of result.rows){
    assert.equal(row.accepted,['zero','boundary'].includes(row.mode),row.mode);
    if(!row.accepted)assert.equal(row.reason,'GOVERNOR_CENSUS_DEADLINE_UNPROVEN',row.mode);
  }
  assert.deepEqual([result.first,result.second,result.recovery],[4000,1,4999]);
});

test('opaque PowerShell census retains one original identity through both reads and verified cleanup', {skip:!windows},()=>{
  const result=run(opaqueCensusNoEffects+opaqueCensusFixture+String.raw`
    $results=@()
    foreach($mode in @('valid','live-undefined-exit-time','denied','invalid-handle','wrong-pid','pid-drift','exited','wait-unknown','wait-abandoned','exit-after-first-read','exit-after-second-read','times-unreadable','wrong-birth','birth-drift-within-microsecond','foreign-image','image-drift','image-unreadable','image-size-mismatch','image-size-limit','late-image','command-unreadable','command-not-string','command-empty','command-nul','command-oversized','command-drift','late-first-read','late-second-read','close-failed','late-close')){
      Reset-OpaqueCensusFixture $mode
      $original=New-OpaqueCensusRow;$observation=New-OpaqueCensusObservation
      $accepted=$true;$reason='';$row=$null
      try{$row=Get-GovernorOpaquePowerShellRowV1 -Process $original -Observation $observation -ExpectedImage ([OpaqueGovernorCensusFixture]::Image)}catch{$accepted=$false;$reason=$_.Exception.Message}
      $results+=,[pscustomobject]@{mode=$mode;accepted=$accepted;reason=$reason;opened=[OpaqueGovernorCensusFixture]::Opened;closed=[OpaqueGovernorCensusFixture]::Closed;reads=[OpaqueGovernorCensusFixture]::Reads;metadata=[OpaqueGovernorCensusFixture]::Metadata;pidReads=[OpaqueGovernorCensusFixture]::PidReads;waits=[OpaqueGovernorCensusFixture]::Waits;originalPreserved=($null -ne $row -and $row.ProcessId -eq 42 -and $row.CreationDate.Ticks -eq $original.CreationDate.Ticks -and $row.ExecutablePath -ceq [OpaqueGovernorCensusFixture]::Image -and $row.CommandLine -ceq [OpaqueGovernorCensusFixture]::Command);nativeBirthRemainder=([OpaqueGovernorCensusFixture]::Birth % 10)}
    }
    ConvertTo-Json -InputObject $results -Depth 5 -Compress
  `);
  assert.equal(result.length,30);
  for(const row of result){
    const positive=['valid','live-undefined-exit-time'].includes(row.mode);
    assert.equal(row.accepted,positive,JSON.stringify(row));
    assert.equal(row.opened,1,row.mode);
    assert.equal(row.closed,['denied','invalid-handle'].includes(row.mode)?0:1,row.mode);
    if(positive){
      assert.equal(row.originalPreserved,true,row.mode);
      assert.deepEqual([row.reads,row.metadata,row.pidReads,row.waits],[2,3,6,6],row.mode);
      assert.equal(row.nativeBirthRemainder,7,'CIM precision must not require native 100 ns equality');
    }else assert.match(row.reason,/^(GOVERNOR_CENSUS_|CENSUS_FIXTURE_COMMAND_UNREADABLE)/,row.mode);
  }
});

test('opaque PowerShell census rejects malformed original metadata before opening a process', {skip:!windows},()=>{
  const result=run(opaqueCensusNoEffects+opaqueCensusFixture+String.raw`
    $results=@()
    foreach($mode in @('zero-pid','negative-pid','string-pid','long-pid','overflow-pid','missing-birth','string-birth','future-birth','old-birth','sub-microsecond-birth','foreign-original-image','invalid-image-type','empty-expected-image')){
      Reset-OpaqueCensusFixture
      $row=New-OpaqueCensusRow;$expected=[OpaqueGovernorCensusFixture]::Image
      switch($mode){
        'zero-pid'{$row.ProcessId=0}
        'negative-pid'{$row.ProcessId=-1}
        'string-pid'{$row.ProcessId='42'}
        'long-pid'{$row.ProcessId=[long]42}
        'overflow-pid'{$row.ProcessId=[uint32]::MaxValue}
        'missing-birth'{$row.CreationDate=$null}
        'string-birth'{$row.CreationDate='2025-01-01T00:00:00Z'}
        'future-birth'{$row.CreationDate=[DateTime]::UtcNow.AddDays(1)}
        'old-birth'{$row.CreationDate=[DateTime]::new(2019,1,1)}
        'sub-microsecond-birth'{$row.CreationDate=$row.CreationDate.AddTicks(1)}
        'foreign-original-image'{$row.ExecutablePath='C:\other\powershell.exe'}
        'invalid-image-type'{$row.ExecutablePath=42}
        'empty-expected-image'{$expected=''}
      }
      $accepted=$true;$reason=''
      try{$null=Get-GovernorOpaquePowerShellRowV1 -Process $row -Observation (New-OpaqueCensusObservation) -ExpectedImage $expected}catch{$accepted=$false;$reason=$_.Exception.Message}
      $results+=,[pscustomobject]@{mode=$mode;accepted=$accepted;reason=$reason;opened=[OpaqueGovernorCensusFixture]::Opened;closed=[OpaqueGovernorCensusFixture]::Closed}
    }
    ConvertTo-Json -InputObject $results -Compress
  `);
  assert.equal(result.length,13);
  for(const row of result){assert.equal(row.accepted,false,row.mode);assert.equal(row.reason,'GOVERNOR_CENSUS_IDENTITY_UNPROVEN',row.mode);assert.equal(row.opened,0,row.mode);assert.equal(row.closed,0,row.mode);}
});

test('opaque PowerShell census accounts for the whole original CIM inventory before absence is complete', {skip:!windows},()=>{
  const result=run(opaqueCensusNoEffects+opaqueCensusFixture+String.raw`
    $powershellExecutable=[OpaqueGovernorCensusFixture]::Image
    $vrGovernorScript='C:\fixture\run-vr-resource-governor.ps1'
    $vrGovernorScriptPattern='run-vr-resource-governor\.ps1'
    function Get-CimInstance {
      param([string]$ClassName,[string]$Filter,[int]$OperationTimeoutSec,[string]$ErrorAction)
      if($ClassName -cne 'Win32_Process' -or $Filter -cne "Name='powershell.exe'" -or $OperationTimeoutSec -ne 5 -or $ErrorAction -cne 'Stop'){throw 'CENSUS_FIXTURE_UNBOUNDED_QUERY'}
      $script:queryCalls++
      if($script:censusMode -ceq 'query-failed'){throw 'CENSUS_FIXTURE_QUERY_UNREADABLE'}
      return $script:censusRows
    }
    $results=@()
    foreach($mode in @('readable-owner','opaque-owner','opaque-unrelated','unrelated-only','empty','mixed','denied','ambiguous-readable','ambiguous-opaque','wrong-readable-image','wrong-name','string-pid','missing-birth','future-birth','bad-command-type','oversized-command','nul-command','bad-image-type','duplicate-pid','malformed-later-row','row-overflow','query-failed')){
      Reset-OpaqueCensusFixture
      $powershellExecutable=[OpaqueGovernorCensusFixture]::Image
      $expected='"'+$powershellExecutable+'" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "'+$vrGovernorScript+'" -Action Watch'
      [OpaqueGovernorCensusFixture]::Command=$expected
      $row=New-OpaqueCensusRow;$script:censusRows=@($row)
      $script:censusMode=$mode;$script:queryCalls=0
      switch($mode){
        'readable-owner'{$row.CommandLine=$expected;$row.ExecutablePath=$powershellExecutable}
        'opaque-unrelated'{[OpaqueGovernorCensusFixture]::Command='powershell.exe -NoProfile -Command unrelated'}
        'unrelated-only'{$row.CommandLine='powershell.exe -NoProfile -Command unrelated'}
        'empty'{$script:censusRows=@()}
        'mixed'{$other=New-OpaqueCensusRow;$other.ProcessId=[uint32]43;$other.CommandLine='powershell.exe -NoProfile -Command unrelated';$script:censusRows=@($other,$row)}
        'denied'{[OpaqueGovernorCensusFixture]::Mode='denied'}
        'ambiguous-readable'{$row.CommandLine=$expected+' extra';$row.ExecutablePath=$powershellExecutable}
        'ambiguous-opaque'{[OpaqueGovernorCensusFixture]::Command=$expected+' extra'}
        'wrong-readable-image'{$row.CommandLine=$expected;$row.ExecutablePath='C:\other\powershell.exe'}
        'wrong-name'{$row.Name='other.exe'}
        'string-pid'{$row.ProcessId='42'}
        'missing-birth'{$row.CreationDate=$null}
        'future-birth'{$row.CreationDate=[DateTime]::UtcNow.AddDays(1)}
        'bad-command-type'{$row.CommandLine=[pscustomobject]@{command='other'}}
        'oversized-command'{$row.CommandLine='x'*32768}
        'nul-command'{$row.CommandLine='other'+[char]0+'tail'}
        'bad-image-type'{$row.ExecutablePath=42}
        'duplicate-pid'{$other=New-OpaqueCensusRow;$other.ProcessId=[int]42;$script:censusRows=@($row,$other)}
        'malformed-later-row'{$other=New-OpaqueCensusRow;$other.ProcessId=[uint32]43;$other.CreationDate=$null;$script:censusRows=@($row,$other)}
        'row-overflow'{$script:censusRows=@($row)*4097}
      }
      $returned=@(Get-VrResourceGovernorProcesses)
      $results+=,[pscustomobject]@{mode=$mode;complete=$script:vrGovernorInventoryComplete;count=$returned.Count;queryCalls=$script:queryCalls;opened=[OpaqueGovernorCensusFixture]::Opened;closed=[OpaqueGovernorCensusFixture]::Closed;birthPreserved=($returned.Count -eq 1 -and $returned[0].CreationDate.Ticks -eq $script:cimFixtureBirth.Ticks)}
    }
    ConvertTo-Json -InputObject $results -Depth 5 -Compress
  `,[governor,caretaker]);
  assert.equal(result.length,22);
  const complete=['readable-owner','opaque-owner','opaque-unrelated','unrelated-only','empty','mixed'];
  const owner=['readable-owner','opaque-owner','mixed'];
  const opened=['opaque-owner','opaque-unrelated','mixed','denied','ambiguous-opaque'];
  for(const row of result){
    assert.equal(row.complete,complete.includes(row.mode),JSON.stringify(row));
    assert.equal(row.count,owner.includes(row.mode)?1:0,row.mode);
    assert.equal(row.queryCalls,1,row.mode);
    assert.equal(row.opened,opened.includes(row.mode)?1:0,row.mode);
    assert.equal(row.closed,opened.includes(row.mode)&&row.mode!=='denied'?1:0,row.mode);
    if(owner.includes(row.mode))assert.equal(row.birthPreserved,true,row.mode);
  }
});

test('opaque PowerShell census refuses a CIM query that returns after its original deadline', {skip:!windows},()=>{
  const result=run(opaqueCensusNoEffects+opaqueCensusFixture+String.raw`
    Reset-OpaqueCensusFixture
    $powershellExecutable=[OpaqueGovernorCensusFixture]::Image
    $vrGovernorScript='C:\fixture\run-vr-resource-governor.ps1';$vrGovernorScriptPattern='run-vr-resource-governor\.ps1'
    $script:queryCalls=0
    function Get-CimInstance {
      param([string]$ClassName,[string]$Filter,[int]$OperationTimeoutSec,[string]$ErrorAction)
      if($OperationTimeoutSec -ne 5 -or $ErrorAction -cne 'Stop'){throw 'CENSUS_FIXTURE_UNBOUNDED_QUERY'}
      $script:queryCalls++
      Start-Sleep -Milliseconds 5100
      return (New-OpaqueCensusRow)
    }
    $timer=[Diagnostics.Stopwatch]::StartNew()
    $returned=@(Get-VrResourceGovernorProcesses)
    [pscustomobject]@{complete=$script:vrGovernorInventoryComplete;count=$returned.Count;elapsed=$timer.Elapsed.TotalMilliseconds;queryCalls=$script:queryCalls;opened=[OpaqueGovernorCensusFixture]::Opened}|ConvertTo-Json -Compress
  `,[governor,caretaker]);
  assert.equal(result.complete,false);
  assert.equal(result.count,0);
  assert.equal(result.queryCalls,1);
  assert.equal(result.opened,0,'late query must be rejected before any native fallback');
  assert.ok(result.elapsed>=5000);
});

test('opaque PowerShell census reads the same live process under the genuine normal Windows token', {skip:normalNativeSkip},()=>{
  const result=run(opaqueCensusNoEffects+String.raw`
    $observation=[pscustomobject]@{clock=[Diagnostics.Stopwatch]::StartNew();lastElapsed=0.0}
    $observed=Get-CimInstance Win32_Process -Filter ('ProcessId='+$PID) -OperationTimeoutSec 5 -ErrorAction Stop
    Assert-GovernorCensusDeadlineV1 $observation
    $original=[pscustomobject]@{ProcessId=$observed.ProcessId;Name=$observed.Name;CreationDate=$observed.CreationDate;ExecutablePath=$observed.ExecutablePath;CommandLine=$null}
    $row=Get-GovernorOpaquePowerShellRowV1 -Process $original -Observation $observation -ExpectedImage 'C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe'
    $api=Get-GovernorNativeMetadataApiV1
    [long]$nativeBirth=0;[long]$nativeExit=0;[long]$kernel=0;[long]$user=0
    if(-not $api::GetProcessTimes($api::GetCurrentProcess(),[ref]$nativeBirth,[ref]$nativeExit,[ref]$kernel,[ref]$user)){throw 'CENSUS_FIXTURE_SELF_TIMES_UNREADABLE'}
    [pscustomobject]@{pidBound=($row.ProcessId -eq $PID);birthPreserved=($row.CreationDate.Ticks -eq $observed.CreationDate.ToUniversalTime().Ticks);microsecondBound=(($nativeBirth-($nativeBirth % 10)) -eq $observed.CreationDate.ToUniversalTime().ToFileTimeUtc());commandMatchesCim=($row.CommandLine -ceq $observed.CommandLine);commandLength=$row.CommandLine.Length;elapsed=$observation.lastElapsed;imageBound=($row.ExecutablePath -ceq 'C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe')}|ConvertTo-Json -Compress
  `);
  for(const field of ['pidBound','birthPreserved','microsecondBound','commandMatchesCim','imageBound'])assert.equal(result[field],true,field);
  assert.ok(result.commandLength>0&&result.commandLength<=32760);
  assert.ok(result.elapsed>=0&&result.elapsed<=5000);
});

test('RDR2 with no headset process protects against repeated same-session Ollama runners only', {skip:!windows}, () => {
  const rows = run(String.raw`
    function Set-GovernorDependencyUnknown {$script:unknown=$true}
    $script:unknown=$false
    $ownerSession=[Diagnostics.Process]::GetCurrentProcess().SessionId
    $game=[pscustomobject]@{Id=833;SessionId=$ownerSession;HasExited=$false;ProcessName='RDR2';Path='E:\SteamLibrary\steamapps\common\Red Dead Redemption 2\RDR2.exe'}
    $script:kills=0
    $fixtureBirth=[datetime]::UtcNow.AddMinutes(-2)
    function Get-Process {param($Name,$ErrorAction,$Id)
      if($Id -eq 741){
        $fresh=[pscustomobject]@{SessionId=$ownerSession;StartTime=$fixtureBirth;HasExited=$false}
        if($mode -eq 'runner-session'){$fresh.SessionId++}
        if($mode -eq 'runner-reused'){$fresh.StartTime=$fixtureBirth.AddTicks(1)}
        $fresh|Add-Member ScriptMethod Dispose {}
        return $fresh
      }
      if($Name -eq 'RDR2'){return $game}
      if($Name -ne 'llama-server'){throw 'unexpected inventory'}
      foreach($session in @($ownerSession,($ownerSession+1))){
        foreach($root in 'Programs\Ollama\lib\ollama','Programs\Other'){
          $p=[pscustomobject]@{Id=741;StartTime=$fixtureBirth;Handle=1;HasExited=$false;SessionId=$session;Path=(Join-Path $env:LOCALAPPDATA "$root\llama-server.exe")}
          $p|Add-Member ScriptMethod Kill {$script:kills++}
          $p|Add-Member ScriptMethod WaitForExit {return $true}
          $p|Add-Member ScriptMethod Dispose {}
          $p
        }
      }
    }
    function Get-ProfileOverride {return $null}
    $CooldownSeconds=90;$ReleaseGraceSeconds=45
    $signal=Get-FlatGameSignal
    $signal|Add-Member NoteProperty gameProcessName $signal.processName
    $signal|Add-Member NoteProperty gameProcessId $signal.processId
    $signal|Add-Member NoteProperty airLinkActive $false
    $profile=Resolve-GamingProfile -Signal $signal
    $effective=[pscustomobject]@{active=$true;profile=$profile;overrideMode='AUTO'}
    $counts=@()
    foreach($mode in 'AUTO','AUTO','FORCE_OFF','inactive','reused','other-session','exited','runner-session','runner-reused','foreign'){
      $effective.overrideMode=$mode
      $effective.active=($mode -ne 'inactive')
      $game.Id=if($mode -eq 'reused'){999}else{833}
      if($mode -eq 'foreign'){$game.Path='C:\Other\RDR2.exe'}
      $game.SessionId=if($mode -eq 'other-session'){$ownerSession+1}else{$ownerSession}
      $game.HasExited=$mode -eq 'exited'
      $script:unknown=$false
      $result=Protect-Rdr2Inference -Signal $signal -Effective $effective
      $after=Protect-Rdr2Inference -Signal $signal -Effective $effective -ObserveOnly
      if($mode -eq 'AUTO' -and ($result.stopped -ne 1 -or $after.observed -ne 1 -or $after.stopped -ne 0)){throw 'unreported reload'}
      if($mode -in @('reused','runner-session','runner-reused') -and -not $script:unknown){throw 'lost game identity was accepted'}
      $counts+=$script:kills
    }
    $game.SessionId=$ownerSession+1
    $game.Path='E:\SteamLibrary\steamapps\common\Red Dead Redemption 2\RDR2.exe'
    $game|Add-Member NoteProperty MainWindowHandle 1
    $script:foreignWindow=$game
    function Get-Process {param($Name,$ErrorAction) return $script:foreignWindow}
    function Test-WindowsGamePresenceActive {return $false}
    if((Get-FlatGameSignal).active){throw 'foreign session selected via generic detector'}
    ConvertTo-Json -InputObject $counts -Compress
  `);
  assert.deepEqual(rows,[1,2,2,2,2,2,2,2,2,2]);
});

test('RDR2 keeps verified unload independent of GPU failure and reports a returning runner', { skip: !windows }, async t => {
  const root = await mkdtemp(join(tmpdir(), 'governor-rdr2-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const state = run(String.raw`
    $stateRoot='${root.replaceAll("'", "''")}';$statePath=Join-Path $stateRoot 'state.json';$telemetryPath=Join-Path $stateRoot 'events.jsonl'
    $lightweightModel='llama3.2:3b'
    function Read-OverrideMode {return 'AUTO'}
    function Read-PrepareLease {return [pscustomobject]@{active=$false;processName='';profileName='';expiresAtUtc=''}}
    function Resolve-GamingProfile {param($Signal,$RequestedProcessName,$RequestedProfileName) return [pscustomobject]@{name='flat-game';processName='RDR2';parkAllModels=$true;lightweightOnly=$true;minFreeVramMiB=4096;cooldownSeconds=90}}
    function Get-GpuSnapshot {Set-GovernorDependencyUnknown;return [pscustomobject]@{available=$false;memoryFreeMiB=16384;memoryUsedMiB=0;memoryTotalMiB=16384;utilizationGpu=0}}
    function Resolve-OllamaExecutable {return 'C:\fixture\ollama.exe'}
    $script:loaded=$true
    function Get-LoadedOllamaModels {param($OllamaExecutable) if($script:loaded){return 'qwen3.5:27b'}}
    function Get-Rdr2GamingProcess {return [pscustomobject]@{Id=4242;HasExited=$false}}
    function Stop-OllamaModel {param($OllamaExecutable,$Model) $script:loaded=$false;return $true}
    function Protect-Rdr2Inference {param($Signal,$Effective,[switch]$ObserveOnly) return [pscustomobject]@{observed=[int]$ObserveOnly.IsPresent;stopped=0}}
    function Append-TelemetryEvent {param($Payload)}
    $signal=[pscustomobject]@{active=$true;flatGameActive=$true;airLinkActive=$false;realAirLinkActive=$false;virtualAirLinkTestActive=$false;gameProcessId=4242;gameProcessName='RDR2';gameExecutablePath='C:\fixture\RDR2.exe';parentProcessId=0;parentProcessName='';parentExecutablePath='';reason='flat-game-process-active'}
    $effective=Resolve-EffectiveState -Signal $signal -PriorState $null
    Invoke-Reconcile -Signal $signal -Effective $effective -PriorState ([pscustomobject]@{phase='GAMING';active=$true;localModelAllowed=$false;reappearanceCount=2})|ConvertTo-Json -Compress -Depth 8
  `);
  assert.deepEqual(state.parkedModels, ['qwen3.5:27b']);
  assert.equal(state.ollamaRuntimeProcessCountAfter, 1);
  assert.equal(state.zeroLocalModelInvariant, false);
  assert.equal(state.evictionHealthy, false);
  assert.equal(state.reappearanceCount, 3);
});


test('zero-byte governor recovery preserves exact unknown custody and requires another qualified census', {skip:normalNativeSkip}, async t=>{
  const root=await realpath(await mkdtemp(join(tmpdir(),'governor-zero-custody-')));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const stateRoot=join(root,'Documents','Stephanos-openclaw-workspace','vr');await mkdir(stateRoot,{recursive:true});
  const result=run(fixtureStatePaths(root)+String.raw`
    $realEpoch=(Get-Item 'Function:Get-GovernorNativeEpochV1').ScriptBlock
    $out=@()
    foreach($mode in @('opaque','active-probe','changed-census','changed-file','stale-epoch','missing-owner','nonempty-invalid','valid')){
      if($mode -ceq 'nonempty-invalid'){[IO.File]::WriteAllBytes($statePath,[byte[]]@(123,1))}else{[IO.File]::WriteAllBytes($statePath,[byte[]]::new(0))}
      $script:censuses=0;$script:epochs=0
      function Get-GovernorNativeEpochV1 {$script:epochs++;$e=& $realEpoch;if($mode -ceq 'stale-epoch' -and $script:epochs -gt 1){$e.bootIdentifier='f'*32};return $e}
      function Get-GovernorProbeCandidatesV1 {param($Clock)
        Assert-GovernorRecoveryDeadlineV1 $Clock;$script:censuses++
        if($mode -ceq 'opaque'){throw 'GOVERNOR_RECOVERY_CENSUS_UNPROVEN'}
        if($mode -ceq 'active-probe' -or ($mode -ceq 'changed-census' -and $script:censuses -eq 3)){return @([pscustomobject]@{processId=[uint32]42;name='nvidia-smi.exe'})}
        if($mode -ceq 'changed-file' -and $script:censuses -eq 1){$stream.WriteByte(123);$stream.Flush($true)}
        return @()
      }
      $script:governorMutationOwner=if($mode -ceq 'missing-owner'){$null}else{Enter-GovernorMutationOwner}
      $recovered=$false;try{$recovered=Invoke-GovernorHeldProbeRecoveryV1}catch{}finally{if($script:governorMutationOwner){Exit-GovernorMutationOwner -Owner $script:governorMutationOwner}}
      $firstCensuses=$script:censuses
      $length=(Get-Item -LiteralPath $statePath).Length;$hasHeld=$false;$local=$null;$heavy=$null;$known=$null;$history='';$archiveHash='';$emptyOriginal=$false;$second=$false
      if($mode -ceq 'valid' -and $length -gt 2){
        $state=Read-GovernorState;$hasHeld=$state.nativeProbeCustodyHeld;$local=$state.localModelAllowed;$heavy=$state.heavyModelAllowed;$known=$state.dependencyObservationKnown;$history=$state.historicalOutcome;$archiveHash=$state.emptyOriginalRecoveryReceiptSha256
        $files=@(Get-ChildItem -LiteralPath (Join-Path $stateRoot 'governor-custody-recovery') -File)
        foreach($row in $files){$raw=[IO.File]::ReadAllBytes($row.FullName);if((Get-GovernorBytesDigestV1 $raw) -ceq $archiveHash){$a=[Text.Encoding]::UTF8.GetString($raw)|ConvertFrom-Json;$emptyOriginal=($a.originalBytesBase64 -ceq '' -and $a.originalSha256 -ceq 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855' -and $a.historicalOutcome -ceq 'UNKNOWN' -and $a.restrictionRetired -eq $false)}}
        $script:governorMutationOwner=Enter-GovernorMutationOwner
        try{$second=Invoke-GovernorHeldProbeRecoveryV1}finally{Exit-GovernorMutationOwner -Owner $script:governorMutationOwner}
        $post=Read-GovernorState; if($post.localModelAllowed -or $post.heavyModelAllowed -or $post.dependencyObservationKnown){throw 'RECOVERY_GRANTED_PERMISSION'}
      }
      $out+=,[pscustomobject]@{mode=$mode;recovered=$recovered;length=$length;firstCensuses=$firstCensuses;held=$hasHeld;local=$local;heavy=$heavy;known=$known;history=$history;emptyOriginal=$emptyOriginal;second=$second}
    }
    ConvertTo-Json -InputObject $out -Compress
  `,[isolatedMutexSources()[0]]);
  for(const row of result){assert.equal(row.recovered,false,row.mode);if(row.mode!=='valid'){assert.ok(row.length<=2,row.mode);assert.equal(row.second,false,row.mode)}}
  const valid=result.at(-1);assert.ok(valid.length>2);assert.equal(valid.firstCensuses,3);assert.equal(valid.held,true);assert.equal(valid.local,false);assert.equal(valid.heavy,false);assert.equal(valid.known,false);assert.equal(valid.history,'UNKNOWN');assert.equal(valid.emptyOriginal,true);assert.equal(valid.second,true);
});

const witnessPath=fileURLToPath(new URL('./windows/GovernorSessionZeroWitnessV1.cs',import.meta.url));
test('Session 0 witness has only negative observation authority',async()=>{
  const source=await readFile(witnessPath,'utf8');
  assert.doesNotMatch(source,/Process\.Start|TerminateProcess|WriteProcessMemory|SetSecurityInfo|CreateOrOpen|Console\.|System\.IO\.File|AdjustTokenPrivileges|RegistryKey/);
  for(const token of ['SessionId=0','OpenProcess(0x101000,false','prior.Command!=row.Command','!Match(pins[row.Pid],row)','MemoryMappedFile.CreateNew','args.Length!=0','ElapsedMilliseconds<120000']) assert.ok(source.includes(token),token);
  const census=caretaker.slice(caretaker.indexOf('function Get-VrResourceGovernorProcesses {'),caretaker.indexOf('function Test-VrResourceGovernorProcessIdentity {'));
  assert.match(census,/Test-GovernorSessionZeroAccessDeniedV1[\s\S]*Get-GovernorOpaquePowerShellRowV1[\s\S]*Assert-GovernorSessionZeroExclusionsV1[\s\S]*vrGovernorInventoryComplete = \$true/);
  assert.match(caretaker,/if\(\$h -eq \[IntPtr\]::Zero\)\{return \(\$code -eq 5\)\}/);
  assert.match(caretaker,/stamp -ne \$again[\s\S]*inverse -ne \(-bnot \$stamp\)[\s\S]*stamp -le \$Started[\s\S]*stamp -gt \$now/);
});

test('Session 0 witness compiles on Framework and refuses possible governor commands without starting the observer',{skip:!windows},async()=>{
  const dir=await mkdtemp(join(tmpdir(),'governor-observer-'));
  try {
    const fixture=join(dir,'fixture.cs'),exe=join(dir,'fixture.exe');
    await writeFile(fixture,String.raw`
using System;
using System.IO.MemoryMappedFiles;
using System.Security.Principal;
class WitnessFixture {
  static int Main() {
    foreach(string line in new[]{null,""," ","x\0y","RUN-VR-RESOURCE-GOVERNOR.PS1","c:\\run-vr-resource-governor -Action Watch",new string('x',32761)})
      if(GovernorSessionZeroWitnessV1.Excluded(line)) return 1;
    if(!GovernorSessionZeroWitnessV1.Excluded("powershell.exe -File Other.ps1")) return 2;
    using(var id=WindowsIdentity.GetCurrent()) {
      if(!new WindowsPrincipal(id).IsInRole(WindowsBuiltInRole.Administrator)) return 0;
      string name=@"Local\Stephanos.TEST."+Guid.NewGuid().ToString("N");
      using(var channel=GovernorSessionZeroWitnessV1.PublishChannel(name,id.User))
      using(var writer=channel.CreateViewAccessor(0,16,MemoryMappedFileAccess.Write))
      using(var reader=MemoryMappedFile.OpenExisting(name,MemoryMappedFileRights.Read|MemoryMappedFileRights.ReadPermissions))
      using(var view=reader.CreateViewAccessor(0,16,MemoryMappedFileAccess.Read)) {
        var security=reader.GetAccessControl();
        if(!security.AreAccessRulesProtected || security.GetOwner(typeof(SecurityIdentifier)).Value!="S-1-5-32-544") return 3;
        writer.Write(0,1234L);
        writer.Write(8,~1234L);
        if(view.ReadInt64(0)!=1234L || view.ReadInt64(8)!=~1234L) return 4;
      }
    }
    return 0;
  }
}`);
    const compile=spawnSync('C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe',
      ['/nologo','/platform:x64','/r:System.Management.dll','/main:WitnessFixture','/out:'+exe,witnessPath,fixture],{encoding:'utf8',timeout:30000});
    assert.equal(compile.status,0,compile.stdout+compile.stderr);
    const check=spawnSync(exe,[],{encoding:'utf8',timeout:5000});
    assert.equal(check.status,0,check.stderr);
  } finally {await rm(dir,{recursive:true,force:true});}
});

test('Session 0 requires a fresh exclusion for every denied row and never adopts them',{skip:!windows},()=>{
  const result=run(opaqueCensusNoEffects+String.raw`
    $powershellExecutable='C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe'
    $vrGovernorScriptPattern='run-vr-resource-governor'
    function Get-CimInstance {
      foreach($i in 42,43){[pscustomobject]@{ProcessId=[uint32]$i;Name='powershell.exe';CreationDate=[DateTime]::UtcNow.AddMinutes(-1);SessionId=[uint32]0;CommandLine=$null;ExecutablePath=$null}}
    }
    function Test-GovernorSessionZeroAccessDeniedV1 {param($Row) return ($Row.SessionId -eq 0)}
    function Assert-GovernorSessionZeroExclusionsV1 {
      param($Rows,$Observation,$Started)
      $script:seen++
      if($Rows.Count -ne 2 -or $Rows[0].ProcessId -ne 42 -or $Rows[1].ProcessId -ne 43 -or $Started -le 0 -or $script:seen -ne 2){throw 'UNPROVEN'}
    }
    $script:seen=0
    $out=foreach($i in 1,2,3){
      $found=@(Get-VrResourceGovernorProcesses)
      [pscustomobject]@{complete=$script:vrGovernorInventoryComplete;count=$found.Count;calls=$script:seen}
    }
    $out|ConvertTo-Json -Compress`,[caretaker]);
  assert.deepEqual(result,[{complete:false,count:0,calls:1},{complete:true,count:0,calls:2},{complete:false,count:0,calls:3}]);
});

test('Session 0 rejects user-owned, writable, inherited and extra observer ACLs',{skip:!windows},()=>{
  const result=run(String.raw`
    $reader='S-1-5-21-111-222-333-444'
    $good='O:BAD:P(A;;0xf000f;;;BA)(A;;0x20004;;;'+$reader+')'
    $out=foreach($sddl in @($good,$good.Replace('O:BA','O:'+$reader),$good.Replace('20004','20006'),$good.Replace('D:P','D:'),($good+'(A;;0x4;;;WD)'))){
      $sec=[IO.MemoryMappedFiles.MemoryMappedFileSecurity]::new()
      $sec.SetSecurityDescriptorSddlForm($sddl)
      try {Assert-GovernorWitnessSecurityV1 $sec $reader; $true}catch{$false}
    }
    $out|ConvertTo-Json -Compress`,[caretaker]);
  assert.deepEqual(result,[true,false,false,false,false]);
});

test('attended observer request parses in Windows PowerShell without launching or elevating',{skip:!windows},async()=>{
  const {governorConsentProgram}=await import('../shared/agents/sovereignCommanderRemoteMailboxV1.mjs');
  const outer=governorConsentProgram(1900000000000);
  const args=outer.match(/\$start\.Arguments='-NoProfile -NonInteractive -Command "([\s\S]+)"'/);
  assert.ok(args);
  const elevated=args[1].replaceAll("''","'");
  const check=String.raw`
    $ErrorActionPreference='Stop'
    $tokens=$null;$errors=$null
    $null=[Management.Automation.Language.Parser]::ParseInput([Console]::In.ReadToEnd(),[ref]$tokens,[ref]$errors)
    if($errors.Count){[Console]::Error.WriteLine($errors[0].Message);exit 1}
    exit 0
  `;
  for(const input of [outer,elevated]){
    const parsed=spawnSync(ps,['-NoProfile','-NonInteractive','-Command',check],{input,encoding:'utf8',timeout:10000});
    assert.equal(parsed.status,0,parsed.stderr);
  }
});


test('governor refusal projection is closed, diagnostic-only and bound to existing lifecycle output',()=>{
  const recovery=governor.slice(governor.indexOf('function Invoke-GovernorHeldProbeRecoveryV1 {'),governor.indexOf('# One cross-process owner'));
  const inventory=caretaker.slice(caretaker.indexOf('function Get-VrResourceGovernorProcesses {'),caretaker.indexOf('function Test-VrResourceGovernorProcessIdentity {'));
  const projection=caretaker.slice(caretaker.indexOf('function ConvertTo-VrResourceGovernorRefusalStageV1 {'),caretaker.indexOf('function Invoke-VrResourceGovernorLifecycle {'));
  const lifecycle=caretaker.slice(caretaker.indexOf('function Invoke-VrResourceGovernorLifecycle {'),caretaker.indexOf('function Invoke-VrResourceGovernorObservedLifecycle {'));
  assert.equal((recovery.match(/Get-GovernorProbeCandidatesV1 \$clock/g)||[]).length,3);
  assert.equal((inventory.match(/Get-CimInstance Win32_Process/g)||[]).length,1);
  assert.match(recovery,/governorRecoveryRefusalStageV1 = 'RECOVERY_EPOCH'[\s\S]*Get-GovernorNativeEpochV1/);
  assert.match(recovery,/governorRecoveryRefusalStageV1 = 'RECOVERY_EMPTY_RESTRICTIVE_PENDING'\s+return \$false/);
  assert.match(recovery,/governorRecoveryRefusalStageV1 = 'NONE'\s+return \$true\s+\} catch \{return \$false\}/);
  assert.match(inventory,/vrGovernorInventoryRefusalStageV1 = 'INVENTORY_SESSION_ZERO_WITNESS'[\s\S]*Assert-GovernorSessionZeroExclusionsV1[\s\S]*vrGovernorInventoryComplete = \$true/);
  assert.match(projection,/if \(\$Stage -cin @\([\s\S]*\)\) \{ return \$Stage \}\s+return 'UNOBSERVED'/);
  assert.doesNotMatch(projection,/Exception|CommandLine|ProcessId|Get-Process|Get-CimInstance|Write-|Start-|Stop-|Invoke-/);
  for (const source of [recovery,inventory]) for (const match of source.matchAll(/RefusalStageV1 = '([A-Z_]+)'/g)) assert.ok(projection.includes("'"+match[1]+"'"),match[1]);
  assert.match(lifecycle,/if \(-not \(Invoke-GovernorHeldProbeRecoveryV1\)\) \{\s+\$result.refusalStage = ConvertTo-VrResourceGovernorRefusalStageV1 \$script:governorRecoveryRefusalStageV1\s+\$result.blocker = 'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_CHILD_CUSTODY_UNPROVEN'; return \$result/);
  assert.match(caretaker,/vrResourceGovernorRefusalStage = \[string\]\$vrGovernorRefusalStage/);
});

test('governor refusal projection reports existing query and held-epoch refusal without exposing exceptions or starting a child',{skip:!windows},()=>{
  const actual=run(String.raw`
    $script:queries=0;$script:mutations=0;$script:epochCalls=0
    function Get-CimInstance {$script:queries++;throw 'private query details'}
    $rows=@(Get-VrResourceGovernorProcesses)
    $queryStage=ConvertTo-VrResourceGovernorRefusalStageV1 $script:vrGovernorInventoryRefusalStageV1
    $queryComplete=$script:vrGovernorInventoryComplete
    function Enter-GovernorMutationOwner {return [pscustomobject]@{acquired=$true;abandoned=$false}}
    function Exit-GovernorMutationOwner {param($Owner)}
    function Assert-GovernorMutationOwner {}
    function Get-VrResourceGovernorProcesses {$script:vrGovernorInventoryComplete=$true;return @()}
    function Get-VrResourceGovernorProgress {param($Process);return [pscustomobject]@{custodyHeld=$true;updatedAtUtc='';fresh=$false}}
    function Get-GovernorNativeEpochV1 {$script:epochCalls++;throw 'private native identity details'}
    function Get-GovernorNativeMetadataApiV1 {$script:mutations++;throw 'unexpected next native stage'}
    function Start-Process {$script:mutations++;throw 'unexpected child start'}
    function Stop-VerifiedVrResourceGovernor {$script:mutations++;throw 'unexpected stop'}
    $r=Invoke-VrResourceGovernorLifecycle -ExpectedAbsent $true -ProgressProven $false
    [pscustomobject]@{queryStage=$queryStage;queryComplete=$queryComplete;count=$rows.Count;queries=$script:queries;
      recoveryStage=$r.refusalStage;blocker=$r.blocker;started=$r.startRequested;stopped=$r.stopped;
      epochCalls=$script:epochCalls;mutations=$script:mutations;unknown=(ConvertTo-VrResourceGovernorRefusalStageV1 'private native identity details');
      wrongCase=(ConvertTo-VrResourceGovernorRefusalStageV1 'recovery_epoch')} | ConvertTo-Json -Compress
`,[governor,caretaker]);
  assert.deepEqual(actual,{queryStage:'INVENTORY_QUERY',queryComplete:false,count:0,queries:1,
    recoveryStage:'RECOVERY_EPOCH',blocker:'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_CHILD_CUSTODY_UNPROVEN',
    started:false,stopped:0,epochCalls:1,mutations:0,unknown:'UNOBSERVED',wrongCase:'UNOBSERVED'});
});


test('governor diagnostic stage is bound to its own lifecycle result, including cleanup and final deadline',()=>{
  const observation=caretaker.slice(caretaker.indexOf('function Invoke-VrResourceGovernorObservedLifecycle {'),caretaker.indexOf('\nfunction ',caretaker.indexOf('function Invoke-VrResourceGovernorObservedLifecycle {')+1));
  const inventory=caretaker.slice(caretaker.indexOf('function Get-VrResourceGovernorProcesses {'),caretaker.indexOf('function Test-VrResourceGovernorProcessIdentity {'));
  assert.match(observation,/if \(\$attempt -eq 0\) \{ \$result.refusalStage = if \(-not \$script:vrGovernorInventoryComplete\)/);
  assert.equal((observation.match(/\$result\.refusalStage\s*=/g)||[]).length,1);
  assert.match(observation,/if \(\$retryClock.Elapsed.TotalMilliseconds -ge 12000\) \{\s+if \(\$attempt -eq 0\) \{[^\n]+'OBSERVATION_RETRY_DEADLINE'[^\n]+\n\s+return \$result\s+\}\s+\$result = Invoke-VrResourceGovernorLifecycle/);
  assert.match(inventory,/if\(\$denied.Count -gt 0\)\{\s+\$script:vrGovernorInventoryRefusalStageV1 = 'INVENTORY_SESSION_ZERO_WITNESS'\s+Assert-GovernorSessionZeroExclusionsV1[^\n]+\n\s+\}\s+\$script:vrGovernorInventoryRefusalStageV1 = 'INVENTORY_FINAL_DEADLINE'\s+Assert-GovernorCensusDeadlineV1/);
  assert.match(caretaker,/if \(\$result.refusalStage -ceq 'RECOVERY_OWNER'\) \{\s+\$result.refusalStage = if \(\$script:governorRecoveryRefusalStageV1 -cin @\('NONE','RECOVERY_EMPTY_RESTRICTIVE_PENDING'\)\) \{ 'RECOVERY_CLEANUP' \}/);
});

test('caretaker timeout after BUSY retains that result stage, not a later incomplete census',{skip:!windows},()=>{
  const r=run(caretakerObservationFixture+String.raw`
    function Get-VrResourceGovernorProcesses {
      $script:observations++
      if($script:observations -eq 1){$script:vrGovernorInventoryComplete=$true;return @()}
      $script:vrGovernorInventoryComplete=$false
      $script:vrGovernorInventoryRefusalStageV1='INVENTORY_METADATA'
      [Threading.Thread]::Sleep(12020)
      return @()
    }
    function Invoke-VrResourceGovernorLifecycle {
      $script:lifecycleCalls++
      [pscustomobject]@{blocker='SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_BUSY';refusalStage='BUSY';restartRequested=$false;startRequested=$false;stopped=0;startedPid=0;baseline=''}
    }
    $r=Invoke-VrResourceGovernorObservedLifecycle
    [pscustomobject]@{blocker=$r.blocker;stage=$r.refusalStage;calls=$script:lifecycleCalls;observations=$script:observations;sleeps=$script:sleeps}|ConvertTo-Json -Compress
`,[caretaker]);
  assert.deepEqual(r,{blocker:'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_BUSY',stage:'BUSY',calls:1,observations:2,sleeps:1});
});

test('completed census followed by slow progress wait reports observation deadline, not inventory refusal',{skip:!windows},()=>{
  const r=run(caretakerObservationFixture+String.raw`
    $script:waits=0
    function Test-VrResourceGovernorProcessCurrent {param($Process) return $true}
    function Wait-VrResourceGovernorProgress {param($Process,$After);$script:waits++;[Threading.Thread]::Sleep(12020);return $false}
    function Invoke-VrResourceGovernorLifecycle {$script:lifecycleCalls++;throw 'unexpected mutation lifecycle'}
    $r=Invoke-VrResourceGovernorObservedLifecycle
    [pscustomobject]@{blocker=$r.blocker;stage=$r.refusalStage;calls=$script:lifecycleCalls;observations=$script:observations;waits=$script:waits;sleeps=$script:sleeps;complete=$script:vrGovernorInventoryComplete;restart=$r.restartRequested;start=$r.startRequested;stopped=$r.stopped;pid=$r.startedPid}|ConvertTo-Json -Compress
`,[caretaker]);
  assert.deepEqual(r,{blocker:'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_OWNER_UNPROVEN',stage:'OBSERVATION_RETRY_DEADLINE',calls:0,observations:1,waits:1,sleeps:0,complete:true,restart:false,start:false,stopped:0,pid:0});
});

test('governor clean and cleanup-exception lifecycle stages preserve exact original outcomes',{skip:!windows},()=>{
  const r=run(String.raw`
    $script:mutations=0;$script:held=$true
    function Enter-GovernorMutationOwner {return [pscustomobject]@{acquired=$true;abandoned=$false}}
    function Exit-GovernorMutationOwner {param($Owner)}
    $process=[pscustomobject]@{ProcessId=42;CreationDate=[DateTime]::UtcNow.AddMinutes(-1)}
    function Get-VrResourceGovernorProcesses {$script:vrGovernorInventoryComplete=$true;return @($process)}
    function Get-VrResourceGovernorProgress {param($Process);return [pscustomobject]@{custodyHeld=$script:held;updatedAtUtc=[DateTime]::UtcNow.ToString('o');fresh=$true}}
    function Invoke-GovernorHeldProbeRecoveryV1 {try{$script:governorRecoveryRefusalStageV1='NONE';return $true}finally{throw 'private cleanup exception'}}
    function Test-VrResourceGovernorProcessCurrent {param($Process) return $true}
    function Start-Process {$script:mutations++;throw 'unexpected start'}
    function Stop-VerifiedVrResourceGovernor {$script:mutations++;throw 'unexpected stop'}
    $cleanup=Invoke-VrResourceGovernorLifecycle -ExpectedProcess $process -ProgressProven $true
    $script:held=$false
    $healthy=Invoke-VrResourceGovernorLifecycle -ExpectedProcess $process -ProgressProven $true
    [pscustomobject]@{cleanupBlocker=$cleanup.blocker;cleanupStage=$cleanup.refusalStage;healthyBlocker=$healthy.blocker;healthyStage=$healthy.refusalStage;mutations=$script:mutations}|ConvertTo-Json -Compress
`,[governor,caretaker]);
  assert.deepEqual(r,{cleanupBlocker:'SOVEREIGN_COMMANDER_VR_RESOURCE_GOVERNOR_START_FAILED',cleanupStage:'RECOVERY_CLEANUP',healthyBlocker:'',healthyStage:'NONE',mutations:0});
});

test('final inventory deadline without denied rows is not a Session 0 witness refusal',{skip:!windows},()=>{
  const r=run(String.raw`
    $script:checks=0;$script:witness=0;$script:queries=0
    function Get-CimInstance {$script:queries++;return @()}
    function Assert-GovernorCensusDeadlineV1 {param($Observation);$script:checks++;if($script:checks -eq 4){throw 'private expiry text'}}
    function Assert-GovernorSessionZeroExclusionsV1 {$script:witness++;throw 'unexpected witness'}
    $rows=@(Get-VrResourceGovernorProcesses)
    [pscustomobject]@{complete=$script:vrGovernorInventoryComplete;stage=$script:vrGovernorInventoryRefusalStageV1;count=$rows.Count;checks=$script:checks;witness=$script:witness;queries=$script:queries}|ConvertTo-Json -Compress
`,[governor,caretaker]);
  assert.deepEqual(r,{complete:false,stage:'INVENTORY_FINAL_DEADLINE',count:0,checks:4,witness:0,queries:1});
});
