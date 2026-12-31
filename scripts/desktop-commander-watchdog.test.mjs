import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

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
  assert.match(runner, /\$before = @\(Get-CommanderProcesses\)/);
  assert.match(runner, /\$after = @\(Get-CommanderProcesses\)/);
  const matcher = runner.slice(runner.indexOf('function Get-CommanderProcesses {'), runner.indexOf('function Resolve-CommanderPackage {'));
  assert.ok(matcher.includes('Get-CimInstance Win32_Process -Filter "Name=\'node.exe\'" -Property Name,CommandLine -ErrorAction SilentlyContinue |'));
  assert.equal(matcher.split('Get-CimInstance Win32_Process').length, 2);
  for (const predicate of [
    "$_.Name -eq 'node.exe'",
    "[string]$_.CommandLine -match 'desktop-commander'",
    String.raw`[string]$_.CommandLine -match 'dist[\\/]index\.js'`,
    String.raw`[string]$_.CommandLine -match '(?:^|\s)remote(?:\s|$)'`,
  ]) assert.ok(matcher.includes(predicate), predicate);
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
