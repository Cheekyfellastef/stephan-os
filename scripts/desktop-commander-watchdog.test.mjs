import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const installerUrl = new URL('./windows/install-desktop-commander-watchdog.ps1', import.meta.url);
const runnerUrl = new URL('./windows/run-desktop-commander-watchdog-hidden.ps1', import.meta.url);
const launcherUrl = new URL('./windows/run-stephanos-scheduled-task-windowless.vbs', import.meta.url);

test('Commander watchdog is fixed, hidden, limited and does not install packages from the network', async () => {
  const [installer, runner, launcher] = await Promise.all([
    readFile(installerUrl, 'utf8'),
    readFile(runnerUrl, 'utf8'),
    readFile(launcherUrl, 'utf8'),
  ]);

  assert.match(installer, /Stephanos Commander Watchdog/);
  assert.match(installer, /desktop-commander-watchdog/);
  assert.match(installer, /RepetitionInterval \(New-TimeSpan -Minutes 1\)/);
  assert.match(installer, /New-ScheduledTaskTrigger -AtStartup/);
  assert.match(installer, /-LogonType S4U/);
  assert.match(installer, /RestartCount 3/);
  assert.match(installer, /requiresInteractiveLogon = \$false/);
  assert.match(installer, /RunLevel Limited/);
  assert.match(installer, /MultipleInstances IgnoreNew/);
  assert.match(installer, /networkInstallAllowed = \$false/);
  assert.match(installer, /pcRestartAllowed = \$false/);
  assert.match(installer, /headlessLauncher = \$true/);

  assert.match(runner, /\$requiredVersion = '0\.2\.52'/);
  assert.match(runner, /@wonderwhy-er\/desktop-commander/);
  assert.match(runner, /dist\\index\.js/);
  assert.match(runner, /ArgumentList @\(\$quotedIndex, 'remote'\)/);
  assert.match(runner, /\$before = Get-CommanderProcessObservation/);
  assert.match(runner, /\$after = Get-CommanderProcessObservation/);
  const matcher = runner.slice(runner.indexOf('function ConvertTo-CommanderProcessObservation {'), runner.indexOf('function Resolve-CommanderPackage {'));
  assert.ok(matcher.includes('Get-CimInstance Win32_Process -Filter "Name=\'node.exe\'" -Property Name,CommandLine -ErrorAction Stop'));
  assert.equal(matcher.split('Get-CimInstance Win32_Process').length, 2);
  for (const predicate of [
    "$row.Name -eq 'node.exe'",
    "$row.CommandLine -match 'desktop-commander'",
    String.raw`$row.CommandLine -match 'dist[\\/]index\.js'`,
    String.raw`$row.CommandLine -match '(?:^|\s)remote(?:\s|$)'`,
  ]) assert.ok(matcher.includes(predicate), predicate);
  assert.match(matcher, /processCount = if \(\$complete\) \{ \[int\]\$matching \} else \{ \$null \}/);
  assert.match(matcher, /DESKTOP_COMMANDER_PROCESS_INVENTORY_UNPROVEN/);
  assert.match(runner, /if \(Test-CommanderLaunchAllowed \$before\) \{/);
  assert.match(runner, /\$after\.complete -and \$after\.processCount -eq 1/);
  assert.match(runner, /DESKTOP_COMMANDER_REMOTE_PROCESS_AMBIGUOUS/);
  assert.match(runner, /healthScope = 'LOCAL_PROCESS_MATCH_ONLY'/);
  assert.match(runner, /localProcessIdentityProven = \$false/);
  assert.match(runner, /remoteConnectionProven = \$false/);
  assert.match(runner, /remoteConnectionState = 'UNPROVEN'/);
  assert.match(runner, /DESKTOP_COMMANDER_WATCHDOG_LOCAL_PROCESS_OBSERVED/);
  assert.match(runner, /-WindowStyle Hidden/);
  assert.match(runner, /SkipSovereignCrossHeal/);
  assert.match(runner, /Stephanos Sovereign Commander/);
  assert.match(runner, /Start-ScheduledTask -TaskName [$]sovereignTaskName/);
  assert.match(runner, /Get-SovereignCommanderHealthContract/);
  assert.match(runner, /continuousRepairGuardian/);
  assert.match(runner, /System[.]Net[.]Http[.]HttpClient/);
  assert.match(runner, /AppData[\\]Roaming/);
  assert.match(runner, /AppData[\\]Local/);
  assert.match(runner, /127[.]0[.]0[.]1:18791\/health/);
  assert.match(runner, /networkInstallAllowed = \$false/);
  assert.match(runner, /packageMutationAllowed = \$false/);
  assert.match(runner, /unrelatedProcessRestartAllowed = \$false/);
  assert.match(runner, /pcRestartAllowed = \$false/);
  assert.doesNotMatch(runner, /npm\s+install|npx\s|Invoke-WebRequest|Invoke-RestMethod|Restart-Computer|shutdown\.exe/i);

  assert.match(launcher, /Case "desktop-commander-watchdog"/);
  assert.match(launcher, /run-desktop-commander-watchdog-hidden\.ps1/);
  assert.match(launcher, /shell\.Run\(command, 0, True\)/);
});

test('actual PowerShell 5.1 pure Commander inventory rejects unknown or duplicate starts', {
  skip: process.platform !== 'win32',
}, async () => {
  const runner = await readFile(runnerUrl, 'utf8');
  const begin = runner.indexOf('function ConvertTo-CommanderProcessObservation {');
  const end = runner.indexOf('function Get-CommanderProcessObservation {', begin);
  assert.ok(begin >= 0 && end > begin);
  // Only the pure classifier and launch predicate are loaded. No WMI,
  // process start, package read, network, task, or watchdog script invocation.
  const fixture = runner.slice(begin, end) + String.raw`
$ErrorActionPreference='Stop'
$ordinary=[pscustomobject]@{Name='node.exe';CommandLine='node.exe app.js'}
$remote=[pscustomobject]@{Name='node.exe';CommandLine='node.exe C:\fixture\desktop-commander\dist\index.js remote'}
$hidden=[pscustomobject]@{Name='node.exe';CommandLine=$null}
$malformed=[pscustomobject]@{Name='node.exe'}
$cases=@(
  @{Rows=@();Succeeded=$true;Complete=$true;Count=0;Starts=$true},
  @{Rows=@($ordinary);Succeeded=$true;Complete=$true;Count=0;Starts=$true},
  @{Rows=@($remote);Succeeded=$true;Complete=$true;Count=1;Starts=$false},
  @{Rows=@($remote,$remote);Succeeded=$true;Complete=$true;Count=2;Starts=$false},
  @{Rows=@();Succeeded=$false;Complete=$false;Count=$null;Starts=$false},
  @{Rows=@($hidden);Succeeded=$true;Complete=$false;Count=$null;Starts=$false},
  @{Rows=@($remote,$hidden);Succeeded=$true;Complete=$false;Count=$null;Starts=$false},
  @{Rows=@($malformed);Succeeded=$true;Complete=$false;Count=$null;Starts=$false},
  @{Rows=@([pscustomobject]@{Name='node.exe';CommandLine=' '});Succeeded=$true;Complete=$false;Count=$null;Starts=$false},
  @{Rows=@([pscustomobject]@{Name='node.exe';CommandLine=17});Succeeded=$true;Complete=$false;Count=$null;Starts=$false},
  @{Rows=@([pscustomobject]@{Name='other.exe';CommandLine='x'});Succeeded=$true;Complete=$false;Count=$null;Starts=$false}
)
foreach($case in $cases){
  $o=ConvertTo-CommanderProcessObservation -Rows $case.Rows -QuerySucceeded $case.Succeeded
  if($o.complete -ne $case.Complete -or $o.processCount -cne $case.Count -or
    (Test-CommanderLaunchAllowed $o) -ne $case.Starts){throw 'INVENTORY_FIXTURE_MISMATCH'}
}
if(Test-CommanderLaunchAllowed ([pscustomobject]@{complete='true';processCount=0})){throw 'COERCED_COMPLETENESS'}
if(Test-CommanderLaunchAllowed ([pscustomobject]@{complete=$true;processCount='0'})){throw 'COERCED_COUNT'}
Write-Output 'PASS:13'
`;
  const powershell = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const result = spawnSync(powershell, ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(fixture, 'utf16le').toString('base64')], {
    encoding: 'utf8', shell: false, windowsHide: true, timeout: 10000, maxBuffer: 4096,
  });
  assert.equal(result.status, 0, result.stderr || String(result.error || ''));
  assert.match(result.stdout, /PASS:13/);
});
