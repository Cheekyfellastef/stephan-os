import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

const windows = new URL('./windows/', import.meta.url);

async function source(name) {
  return readFile(new URL(name, windows), 'utf8');
}

test('installer registers one hidden minute supervisor with overlap rejection', async () => {
  const installer = await source('install-battle-bridge-recovery-mesh.ps1');
  assert.match(installer, /Stephanos Battle Bridge Recovery Mesh/);
  assert.match(installer, /RepetitionInterval \(New-TimeSpan -Minutes 1\)/);
  assert.match(installer, /-MultipleInstances IgnoreNew/);
  assert.match(installer, /-Hidden/);
  assert.match(installer, /recovery-mesh/);
  assert.match(installer, /New-ScheduledTaskPrincipal -UserId \$currentUser -LogonType S4U -RunLevel Limited/);
  assert.doesNotMatch(installer, /-LogonType Interactive\b/);
  assert.match(installer, /maximumConcurrentExecutors = 1/);
  assert.match(installer, /wscriptExe = 'C:\\Windows\\System32\\wscript\.exe'/);
  assert.doesNotMatch(installer, /env:SystemRoot/);
  assert.match(installer, /registrationApplied = \$false/);
  assert.match(installer, /installed = \[bool\]\$registrationApplied/);
  assert.match(installer, /startedNow = \[bool\]\$startApplied/);
  assert.match(installer, /whatIf = \[bool\]\$WhatIfPreference/);
  assert.doesNotMatch(installer, /RunLevel Highest|Restart-Computer|Stop-Process|Invoke-Expression|git\s+(?:reset|clean|checkout)/i);
});

test('canonical S4U Recovery Mesh tasks are reused without privileged re-registration', async () => {
  const installer = await source('install-battle-bridge-recovery-mesh.ps1');
  assert.match(installer, /function Test-CanonicalTaskDefinition/);
  assert.match(installer, /Test-TaskPrincipalMatchesCurrentUser/);
  assert.match(installer, /MSFT_TaskBootTrigger/);
  assert.match(installer, /MSFT_TaskLogonTrigger/);
  assert.match(installer, /MSFT_TaskTimeTrigger/);
  assert.match(installer, /Principal\.LogonType -ne 'S4U'/);
  assert.match(installer, /Principal\.RunLevel -ne 'Limited'/);
  assert.match(installer, /Settings\.MultipleInstances -ne 'IgnoreNew'/);
  assert.match(installer, /Settings\.StartWhenAvailable -ne \$true/);
  assert.match(installer, /ExpectedExecutionTimeLimit 'PT3M'/);
  assert.match(installer, /ExpectedRepetitionInterval 'PT1M'/);
  assert.match(installer, /if \(\$existingRecoveryTaskCanonical\) \{\s*\$registrationApplied = \$true/s);
  assert.match(installer, /registrationMutated = \$false/);
  assert.match(installer, /reusedCanonicalTask = \[bool\]\(\$existingRecoveryTaskCanonical -and -not \$registrationMutated\)/);
  assert.match(installer, /ExpectedExecutionTimeLimit 'PT2M'/);
  assert.match(installer, /ExpectedRepetitionInterval 'PT5M'/);
  assert.match(installer, /if \(\$existingGuardianTaskCanonical\) \{\s*\$guardianRegistrationApplied = \$true\s*\$guardianReusedCanonicalTask = \$true/s);
  assert.match(installer, /guardianRegistrationMutated = \[bool\]\$guardianRegistrationMutated/);
  assert.match(installer, /guardianReusedCanonicalTask = \[bool\]\$guardianReusedCanonicalTask/);
  assert.match(installer, /else \{\s*Register-ScheduledTask -TaskName \$taskName/s);
  assert.match(installer, /else \{\s*Register-ScheduledTask -TaskName \$guardianTaskName/s);
});

test('Recovery Mesh installer SID helper remains singular and structurally intact', async () => {
  const installer = await source('install-battle-bridge-recovery-mesh.ps1');
  const occurrences = (pattern) => (installer.match(pattern) || []).length;

  assert.equal(occurrences(/function Resolve-TaskPrincipalSid/g), 1);
  assert.equal(occurrences(/function Test-TaskPrincipalMatchesCurrentUser/g), 1);
  assert.equal(occurrences(/function Test-CanonicalTaskDefinition/g), 1);
  assert.equal(occurrences(/\$escapedLauncherPath\s*=/g), 1);
  assert.equal(occurrences(/\[pscustomobject\]@\{/g), 1);
  assert.ok(installer.includes("if ($PrincipalUserId -match '^S-\\d-\\d+(?:-\\d+)+$') {"));
  assert.doesNotMatch(installer, /\+\$escapedLauncherPath\s*=/);
});


test('package lifecycle commands pin the canonical PowerShell host', async () => {
  const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  for (const name of [
    'stephanos:battle-bridge:recovery-mesh:install',
    'stephanos:battle-bridge:recovery-mesh:status',
    'stephanos:battle-bridge:recovery-mesh:uninstall',
  ]) {
    assert.match(packageJson.scripts[name], /^"C:\\Windows\\System32\\WindowsPowerShell\\v1\.0\\powershell\.exe" /);
    assert.doesNotMatch(packageJson.scripts[name], /^powershell\b/i);
  }
  assert.equal(
    packageJson.scripts['stephanos:battle-bridge:recovery-mesh'],
    '"C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%USERPROFILE%\\Documents\\GitHub\\stephan-os\\scripts\\windows\\run-battle-bridge-recovery-mesh-hidden.ps1"',
  );
  assert.doesNotMatch(packageJson.scripts['stephanos:battle-bridge:recovery-mesh'], /-File scripts[\\/]/);
  assert.doesNotMatch(packageJson.scripts['stephanos:battle-bridge:recovery-mesh'], /^node\b/i);
});

test('windowless launcher pins recovery mesh to one fixed source runner', async () => {
  const [vbs, hidden, verifier] = await Promise.all([
    source('run-stephanos-scheduled-task-windowless.vbs'),
    source('run-battle-bridge-recovery-mesh-hidden.ps1'),
    source('verify-battle-bridge-recovery-mesh-mutex.ps1'),
  ]);
  assert.match(vbs, /Case "recovery-mesh"[\s\S]*run-battle-bridge-recovery-mesh-hidden\.ps1/);
  assert.match(vbs, /powershellExe = "C:\\Windows\\System32\\WindowsPowerShell\\v1\.0\\powershell\.exe"/);
  assert.doesNotMatch(vbs, /ExpandEnvironmentStrings\("%SystemRoot%"\)/);
  assert.match(hidden, /scripts\\battle-bridge-recovery-mesh\.mjs/);
  assert.match(hidden, /System\.Threading\.Mutex/);
  assert.match(hidden, /STEPHANOS_RECOVERY_MESH_MUTEX_HELD = '1'/);
  assert.match(hidden, /STEPHANOS_RECOVERY_MESH_LAUNCHER_PID/);
  assert.match(hidden, /C:\\Program Files\\nodejs\\node\.exe/);
  assert.doesNotMatch(hidden, /Get-Command node/);
  assert.match(hidden, /regardless of PID reuse/);
  assert.doesNotMatch(hidden, /Get-Process -Id/);
  assert.match(hidden, /Get-RecoveryLockPathBaseline/);
  assert.match(hidden, /Assert-RecoveryLockPathBaseline/);
  assert.match(hidden, /OpenVerifiedForDelete/);
  assert.match(hidden, /DeleteByHandle/);
  assert.match(hidden, /RECOVERY_LOCK_MULTIPLE_LINKS_REJECTED/);
  assert.doesNotMatch(hidden, /\[System\.IO\.File\]::Delete\(\$lockPath\)/);
  assert.match(verifier, /Mutex\]::OpenExisting\('Local\\StephanosBattleBridgeRecoveryMeshV1'\)/);
  assert.match(verifier, /node\.ParentProcessId -eq \$LauncherPid/);
  assert.match(verifier, /C:\\Windows\\System32\\WindowsPowerShell\\v1\.0\\powershell\.exe/);
  assert.match(verifier, /launcher\.ExecutablePath/);
  assert.match(verifier, /node\.ExecutablePath/);
  assert.match(verifier, /\$expectedCommandLine = '\"\{0\}\"  -NoProfile -NonInteractive -ExecutionPolicy Bypass -File \"\{1\}\"'/);
  assert.match(verifier, /\$launcherCommandLineMatches = \$launcher -and \[string\]::Equals\(\[string\]\$launcher\.CommandLine, \$expectedCommandLine/);
  assert.match(verifier, /\$processLineageMatches = \[int\]\$verifier\.ParentProcessId -eq \$NodePid -and \[int\]\$node\.ParentProcessId -eq \$LauncherPid/);
  assert.match(verifier, /if \(-not \$processLineageMatches -or -not \$nodeExecutableMatches -or -not \$launcherExecutableMatches -or -not \$launcherCommandLineMatches\)/);
  assert.doesNotMatch(verifier, /CommandLine -notmatch/);
  assert.match(verifier, /RECOVERY_MESH_MUTEX_NOT_OWNED_BY_LAUNCHER/);
  assert.doesNotMatch(hidden, /["']-Command["']|Invoke-Expression|Start-Process/);
});

test('fixed probe can start only four named tasks and cannot restart the PC or mutate source', async () => {
  const probe = await source('probe-battle-bridge-recovery-mesh.ps1');
  for (const task of [
    'Stephanos Mission Orchestrator Worker Watchdog',
    'Stephanos Battle Bridge GitHub Command Mailbox',
    'Stephanos Battle Bridge Backend',
    'OpenClaw Gateway',
  ]) assert.match(probe, new RegExp(task));
  assert.match(probe, /\[ValidateSet\('Inspect', 'Recover'\)\]/);
  assert.match(probe, /Start-ScheduledTask -TaskName \$spec\.Name/);
  assert.match(probe, /function Test-TaskAuthority/);
  assert.match(probe, /Principal\.UserId/);
  assert.match(probe, /Principal\.LogonType\s+-eq\s+'Interactive'/);
  assert.match(probe, /Principal\.RunLevel\s+-eq\s+'Limited'/);
  assert.match(probe, /Settings\.MultipleInstances\s+-eq\s+'IgnoreNew'/);
  assert.match(probe, /Settings\.Enabled\s+-eq\s+\$true/);
  assert.match(probe, /if \(-not \$observed\.authorityCanonical\) \{ continue \}/);
  assert.match(probe, /mailboxTask\.lastTaskResult -eq 0/);
  assert.match(probe, /battle-bridge-backend-freshness-probe\.mjs/);
  assert.match(probe, /\/api\/mission-operations/);
  assert.match(probe, /BACKEND_CURRENT/);
  assert.match(probe, /Get-NetTCPConnection -LocalPort 8787 -State Listen/);
  assert.match(probe, /Get-CimInstance Win32_Process/);
  assert.match(probe, /BACKEND_LISTENER_IDENTITY_CHANGED/);
  assert.match(probe, /BACKEND_TASK_PROCESS_OWNERSHIP_STALE_OR_INVALID/);
  assert.match(probe, /BACKEND_TASK_PROCESS_LINEAGE_NOT_PROVEN/);
  assert.match(probe, /processStartTimeUtc/);
  assert.match(probe, /--expected-source-head \$ExpectedSourceHead/);
  assert.match(probe, /BACKEND_LISTENER_OWNERSHIP_UNVERIFIABLE/);
  assert.doesNotMatch(probe, /function Test-HttpHealth/);
  assert.match(probe, /http:\/\/127\.0\.0\.1:18789\/health/);
  assert.match(probe, /http:\/\/127\.0\.0\.1:18789\/identity/);
  assert.match(probe, /product\s+-eq\s+'OpenClaw'/);
  assert.match(probe, /identityVerified/);
  assert.match(probe, /C:\\Program Files\\Git\\cmd\\git\.exe/);
  assert.match(probe, /wscriptPath = 'C:\\Windows\\System32\\wscript\.exe'/);
  assert.match(probe, /\$canonicalPowerShell/);
  assert.doesNotMatch(probe, /& powershell\.exe/);
  assert.doesNotMatch(probe, /& git\.exe/);
  assert.doesNotMatch(probe, /Test-TcpHealth/);
  assert.match(probe, /expectedArguments = "\/\/B \/\/NoLogo/);
  assert.match(probe, /\[string\]::Equals\(\$arguments, \$expectedArguments/);
  assert.doesNotMatch(probe, /arguments -match/);
  assert.doesNotMatch(probe, /Restart-Computer|Stop-Process|Invoke-Expression|git\s+(?:reset|clean|checkout|switch)|Remove-Item/i);
});

test('backend autostart contract rejects overlapping task instances', async () => {
  const installer = await source('install-stephanos-backend-autostart.ps1');
  assert.match(installer, /New-ScheduledTaskPrincipal -UserId \$currentUser -LogonType Interactive -RunLevel Limited/);
  assert.match(installer, /New-ScheduledTaskSettingsSet[^\r\n]*-MultipleInstances IgnoreNew/);
  assert.doesNotMatch(installer, /RunLevel Highest|-MultipleInstances Parallel/);
});

test('canonical task definition beside an unrelated listener cannot establish backend ownership', async () => {
  const probe = await source('probe-battle-bridge-recovery-mesh.ps1');
  assert.match(probe, /Equals\(\$executable, \$canonicalNode/);
  assert.match(probe, /BACKEND_LISTENER_EXECUTABLE_FOREIGN/);
  assert.match(probe, /function Test-CanonicalBackendCommandLine/);
  assert.match(probe, /-replace '\\s\+', ' '/);
  assert.match(probe, /STEPHANOS_BACKEND_BOOTSTRAP_BASE64/);
  assert.match(probe, /--input-type=module --eval/);
  assert.match(probe, /Test-CanonicalBackendCommandLine -CommandLine \(\[string\]\$process\.CommandLine\) -ExpectedSourceHead \$ExpectedSourceHead/);
  assert.match(probe, /BACKEND_LISTENER_COMMAND_FOREIGN/);
  assert.match(probe, /receipt\.pid -eq \$listenerAfter\.pid/);
  assert.doesNotMatch(probe, /CommandLine -match|Invoke-Expression/i);
});

test('listener identity change between response probe and ownership recheck fails closed', async () => {
  const probe = await source('probe-battle-bridge-recovery-mesh.ps1');
  assert.match(probe, /\$listenerBefore = Get-BackendListenerIdentity[\s\S]*& \$canonicalNode[\s\S]*\$listenerAfter = Get-BackendListenerIdentity/);
  assert.match(probe, /listenerBefore\.pid -ne \$listenerAfter\.pid/);
  assert.match(probe, /listenerBefore\.creationTimeUtc -ne \$listenerAfter\.creationTimeUtc/);
  assert.match(probe, /BACKEND_LISTENER_IDENTITY_CHANGED/);
});

test('unsupported ownership inspection reports an explicit fail-closed blocker', async () => {
  const probe = await source('probe-battle-bridge-recovery-mesh.ps1');
  assert.match(probe, /Get-NetTCPConnection[^\r\n]*-ErrorAction Stop/);
  assert.match(probe, /Get-CimInstance Win32_Process[^\r\n]*-ErrorAction Stop/);
  assert.match(probe, /\$reason = 'BACKEND_LISTENER_OWNERSHIP_UNVERIFIABLE'/);
  assert.doesNotMatch(probe, /BACKEND_LISTENER_OWNERSHIP_UNVERIFIABLE'\s*}\s*catch\s*{\s*return[^\r\n]*healthy = \$true/);
});

test('ingress adapter has four fixed routes and nonce-gates break glass', async () => {
  const request = await source('request-battle-bridge-recovery.ps1');
  for (const route of ['GITHUB_MAILBOX','TAILSCALE_CONTROL','OPENCLAW_WHATSAPP','AUTHENTICATED_BREAK_GLASS']) assert.match(request, new RegExp(route));
  assert.match(request, /IssueBreakGlassNonce/);
  assert.match(request, /BREAK_GLASS_NONCE_MISMATCH/);
  assert.match(request, /FileMode\]::CreateNew/);
  assert.match(request, /BREAK_GLASS_NONCE_ALREADY_CLAIMED/);
  assert.match(request, /TAILSCALE_SSH_IDENTITY_NOT_VERIFIED/);
  assert.match(request, /TAILSCALE_SSH_PROCESS_ANCESTOR_REQUIRED/);
  assert.match(request, /C:\\Program Files\\Tailscale\\tailscale\.exe/);
  assert.doesNotMatch(request, /Get-Command tailscale/);
  assert.match(request, /Get-NetTCPConnection -State Established/);
  assert.match(request, /OPENCLAW_HOST_PROOF_REQUIRED/);
  assert.match(request, /OPENCLAW_HOST_PROCESS_IDENTITY_INVALID/);
  assert.match(request, /OPENCLAW_GATEWAY_PROCESS_OWNERSHIP_INVALID/);
  assert.match(request, /OPENCLAW_GATEWAY_RUNTIME_IDENTITY_INVALID/);
  assert.match(request, /openclaw\.plugin-sdk\.authenticated-command/);
  assert.match(request, /OPENCLAW_CALLER_SUPPLIED_EVIDENCE_REJECTED/);
  assert.match(request, /RECOVERY_GITHUB_RECEIPT_AUTHORITY_INVALID/);
  assert.match(request, /Get-CanonicalMailboxReceiptFilename/);
  assert.match(request, /-C \$repoRoot rev-parse HEAD/);
  assert.match(request, /C:\\Program Files\\Git\\cmd\\git\.exe/);
  assert.match(request, /wscriptPath = 'C:\\Windows\\System32\\wscript\.exe'/);
  assert.doesNotMatch(request, /Get-Command git/);
  assert.match(request, /RECOVERY_ROUTE_EVIDENCE_ISSUER_INVALID/);
  assert.match(request, /stephanos\.battle-bridge-recovery-auth-evidence\.v1/);
  assert.match(request, /RECOVERY_MESH_TASK_ACTION_INVALID/);
  assert.match(request, /RECOVERY_MESH_TASK_PRINCIPAL_INVALID/);
  assert.match(request, /Test-TaskPrincipalMatchesCurrentUser/);
  assert.match(request, /Resolve-TaskPrincipalSid/);
  assert.match(request, /WindowsIdentity\]::GetCurrent\(\)/);
  assert.match(request, /Test-TaskPrincipalMatchesCurrentUser -PrincipalUserId \(\[string\]\$task\.Principal\.UserId\)/);
  assert.doesNotMatch(request, /Principal\.UserId, \$currentUser/);
  assert.match(request, /Principal\.LogonType -ne 'S4U'/);
  assert.match(request, /RECOVERY_MESH_TASK_SETTINGS_INVALID/);
  assert.match(request, /MultipleInstances/);
  assert.match(request, /ExecutionTimeLimit/);
  assert.match(request, /FileAttributes\]::ReparsePoint/);
  assert.match(request, /RECOVERY_PATH_REPARSE_ANCESTOR_REJECTED/);
  assert.match(request, /StephanosRecoveryPathIdentity/);
  assert.match(request, /Assert-StablePathBaseline -Baseline \$pathBaseline/);
  assert.match(request, /Start-ScheduledTask -TaskName \$taskName/);
  assert.doesNotMatch(request, /Invoke-Expression|Start-Process|Restart-Computer|Stop-Process|git\s+/i);
});

test('uninstall removes only the coordinator and preserves every underlying service and receipt', async () => {
  const uninstall = await source('uninstall-battle-bridge-recovery-mesh.ps1');
  assert.match(uninstall, /Unregister-ScheduledTask -TaskName \$taskName/);
  assert.match(uninstall, /unregisterApplied = \$false/);
  assert.match(uninstall, /removed = \[bool\]\(\$unregisterApplied -and -not \$taskPresentAfter\)/);
  assert.match(uninstall, /whatIf = \[bool\]\$WhatIfPreference/);
  assert.match(uninstall, /workerPreserved = \$true/);
  assert.match(uninstall, /mailboxPreserved = \$true/);
  assert.match(uninstall, /sharedWorkspaceReceiptsPreserved = \$true/);
  assert.doesNotMatch(uninstall, /Remove-Item|git\s+|Stop-Process|Restart-Computer/i);
});

test('exact-head backend authority tolerates only canonical unstaged runtime-memory and UI-dist dirt', async () => {
  const [starter, probe] = await Promise.all([
    source('start-stephanos-backend.ps1'),
    source('probe-battle-bridge-recovery-mesh.ps1'),
  ]);
  assert.match(starter, /status '--porcelain=v1' '--untracked-files=no'/);
  assert.match(starter, /\$runtimeMemoryPath = 'stephanos-server\/data\/memory\/durable-memory\.json'/);
  assert.match(starter, /\$runtimeDistPrefix = 'apps\/stephanos\/dist\/'/);
  assert.match(starter, /\$status -eq ' M' -and \$path -eq \$runtimeMemoryPath/);
  assert.match(starter, /function Test-RuntimeUiDistStatus[\s\S]*\$Status -eq ' M' -or \$Status -eq ' D'/);
  assert.match(starter, /Test-RuntimeUiDistStatus -Status \$status[\s\S]*\$path\.StartsWith\(\$runtimeDistPrefix, \[System\.StringComparison\]::Ordinal\)/);
  assert.match(starter, /Backend startup requires source-tracked files to be unmodified at exact head/);
  assert.match(starter, /trackedWorktreeClean = -not \(\$RuntimeMemoryDirty -or \$RuntimeDistDirty\)/);
  assert.match(starter, /sourceWorktreeClean = \$true/);
  assert.match(starter, /runtimeMemoryDirtTolerated = \$RuntimeMemoryDirty/);
  assert.match(starter, /runtimeDistDirtTolerated = \$RuntimeDistDirty/);
  assert.match(probe, /function Get-CanonicalTrackedWorktreeAssessment/);
  assert.match(probe, /function Assert-CanonicalSourceWorktreeClean/);
  assert.equal((probe.match(/Assert-CanonicalSourceWorktreeClean -GitExecutable/g) || []).length, 2);
  assert.match(probe, /RECOVERY_CANONICAL_TRACKED_WORKTREE_INSPECTION_FAILED/);
  assert.match(probe, /RECOVERY_CANONICAL_TRACKED_SOURCE_WORKTREE_DIRTY/);
  assert.match(probe, /\$receiptSourceClean/);
  assert.match(probe, /\$receiptTrackedTruth/);
  assert.match(probe, /sourceWorktreeClean = \$true/);
  assert.match(probe, /runtimeMemoryDirtTolerated = \[bool\]\$afterWorktree\.RuntimeMemoryDirty/);
  assert.doesNotMatch(starter, /--untracked-files=all/);
  assert.doesNotMatch(probe, /--untracked-files=all/);
});

test('recovery does not re-run an already verified backend task', async () => {
  const probe = await source('probe-battle-bridge-recovery-mesh.ps1');
  const sourceIdentityIndex = probe.indexOf("$sourceControlExecutable = 'C:\\Program Files\\Git\\cmd\\git.exe'");
  const beforeIndex = probe.indexOf('$before = @{}');
  const preflightIndex = probe.indexOf("$backendBeforeRecovery = if ($Mode -eq 'Recover')");
  const recoveryLoopIndex = probe.indexOf("if ($Mode -eq 'Recover') {", preflightIndex + 1);
  assert.ok(sourceIdentityIndex >= 0 && sourceIdentityIndex < beforeIndex);
  assert.ok(beforeIndex < preflightIndex && preflightIndex < recoveryLoopIndex);
  assert.match(probe, /Get-BackendFreshnessHealth -ExpectedSourceHead \$sourceHead -BackendTask \$before\.backend/);
  assert.match(probe, /if \(\$spec\.Id -eq 'backend' -and \$backendBeforeRecovery\.healthy\) \{[\s\S]*?\$backendRestartSkippedAsCurrent = \$true[\s\S]*?continue/);
  assert.match(probe, /backendRestartSkippedAsCurrent = \[bool\]\$backendRestartSkippedAsCurrent/);
  assert.doesNotMatch(probe, /\$spec\.Id -eq 'backend' -and \[string\]\$observed\.state/);
});


test('Recovery Mesh probe uses resolved task SIDs without weakening task admission', async (t) => {
  const probe = await source('probe-battle-bridge-recovery-mesh.ps1');
  assert.match(probe, /function Resolve-TaskPrincipalSid/);
  assert.match(probe, /SecurityIdentifier\]::new\(\$PrincipalUserId\)/);
  assert.match(probe, /NTAccount\]::new\(\$PrincipalUserId\)\)\.Translate/);
  assert.match(probe, /Resolve-TaskPrincipalSid -PrincipalUserId \(\[string\]\$Task\.Principal\.UserId\)/);
  assert.match(probe, /Equals\(\$principalSid, \$currentSid, \[System\.StringComparison\]::Ordinal\)/);
  assert.doesNotMatch(probe, /Equals\(\[string\]\$Task\.Principal\.UserId,\s*\$currentUser/);
  if (process.platform !== 'win32') {
    t.diagnostic('Real SID identity cases run on Windows CI');
    return;
  }
  // Execute only the two pure functions, NOT the probe or any scheduled task.
  const begin = probe.indexOf('function Resolve-TaskPrincipalSid {');
  const end = probe.indexOf('function Get-TaskHealth {', begin);
  assert.ok(begin >= 0 && end > begin);
  const functions = probe.slice(begin, end);
  const harness = String.raw`
$ErrorActionPreference = 'Stop'
` + functions + `
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$short = ([string]$identity.Name -split '\\\\')[-1]
$sid = $identity.User.Value
function Assert-Identity([string]$name, [string]$user, [string]$logon,
    [string]$level, [bool]$enabled, [string]$instances, [bool]$expected) {
    $task = [pscustomobject]@{
        Principal = [pscustomobject]@{ UserId = $user; LogonType = $logon; RunLevel = $level }
        Settings = [pscustomobject]@{ Enabled = $enabled; MultipleInstances = $instances }
    }
    if ((Test-TaskAuthority -Task $task) -ne $expected) { throw "RECOVERY_SID_IDENTITY_FAILED:$name" }
}
Assert-Identity 'canonical' $identity.Name 'Interactive' 'Limited' $true 'IgnoreNew' $true
Assert-Identity 'sid-form' $sid 'Interactive' 'Limited' $true 'IgnoreNew' $true
Assert-Identity 'short-name' $short 'Interactive' 'Limited' $true 'IgnoreNew' $true
Assert-Identity 'foreign' 'S-1-5-18' 'Interactive' 'Limited' $true 'IgnoreNew' $false
Assert-Identity 'unresolvable' 'INVALID_ACCOUNT_993371' 'Interactive' 'Limited' $true 'IgnoreNew' $false
Assert-Identity 'elevated' $sid 'Interactive' 'Highest' $true 'IgnoreNew' $false
Assert-Identity 'wrong-logon' $sid 'S4U' 'Limited' $true 'IgnoreNew' $false
Assert-Identity 'disabled' $sid 'Interactive' 'Limited' $false 'IgnoreNew' $false
Assert-Identity 'parallel' $sid 'Interactive' 'Limited' $true 'Parallel' $false
'RECOVERY_MESH_SID_REGRESSION_PASS'
`;
  const powershell = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
  const result = spawnSync(powershell, ['-NoProfile', '-NonInteractive',
    '-EncodedCommand', Buffer.from(harness, 'utf16le').toString('base64')], {
    shell: false, windowsHide: true, encoding: 'utf8', timeout: 15000, maxBuffer: 8192,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, (result.stderr || '').slice(0, 600));
  assert.equal(result.stdout.trim(), 'RECOVERY_MESH_SID_REGRESSION_PASS');
});


test('Recovery Mesh pins both exact backend bootstrap command spellings', async () => {
  const sourceText = await source('probe-battle-bridge-recovery-mesh.ps1');
  const begin = sourceText.indexOf('function Test-CanonicalBackendCommandLine {');
  const end = sourceText.indexOf('function Test-RuntimeUiDistStatus', begin);
  assert.ok(begin >= 0 && end > begin);
  const block = sourceText.slice(begin, end);
  assert.match(block, /\$expectedQuotedCommand\s*=/);
  assert.match(block, /\$expectedUnquotedCommand\s*=/);
  assert.match(block, /\[string\]::Equals\(\$commandLine,\s*\$expectedQuotedCommand/);
  assert.match(block, /\[string\]::Equals\(\$commandLine,\s*\$expectedUnquotedCommand/);
  assert.doesNotMatch(block, /\$expectedCommands\s*=\s*@/);
  assert.doesNotMatch(block, /-match\s+|\.Contains\(/);
});

test('ordinary Inspect does not repeat the unused pre-Recover task census', async (t) => {
  const probe = await source('probe-battle-bridge-recovery-mesh.ps1');
  const begin = probe.indexOf('$before = @{}');
  const end = probe.indexOf('$worker = Get-WorkerHealth', begin);
  assert.ok(begin >= 0 && end > begin);
  const actual = probe.slice(begin,end);
  assert.match(actual, /\$before = @\{\}\s*(?:#[^\r\n]*\s*)*if \(\$Mode -eq 'Recover'\) \{\s*foreach \(\$spec in \$taskSpecs\) \{ \$before\[\$spec\.Id\] = Get-TaskHealth -Spec \$spec \}\s*\}/);
  assert.match(actual, /\$after = @\{\}\s*foreach \(\$spec in \$taskSpecs\) \{ \$after\[\$spec\.Id\] = Get-TaskHealth -Spec \$spec \}/);
  assert.equal((actual.match(/Get-TaskHealth -Spec \$spec/g) || []).length,2);
  assert.match(actual, /if \(-not \$observed\.present\) \{ continue \}[\s\S]*if \(-not \$observed\.actionCanonical\) \{ continue \}[\s\S]*if \(-not \$observed\.authorityCanonical\) \{ continue \}/);
  assert.match(actual, /Get-BackendFreshnessHealth -ExpectedSourceHead \$sourceHead -BackendTask \$before\.backend/);
  if (process.platform !== 'win32') {
    t.diagnostic('Actual orchestration with inert task stubs runs on Windows CI; no live task action.');
    return;
  }
  // Exercise the original source slice only. All task and backend commands
  // are local inert functions; no installed scheduler or process is contacted.
  const encoded = Buffer.from(actual,'utf16le').toString('base64');
  const harness = String.raw`$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$part = [scriptblock]::Create([Text.Encoding]::Unicode.GetString([Convert]::FromBase64String('__SLICE__')))
$taskSpecs = @(
  [pscustomobject]@{Id='watchdog'; Name='watchdog fixture'},
  [pscustomobject]@{Id='mailbox'; Name='mailbox fixture'},
  [pscustomobject]@{Id='backend'; Name='backend fixture'},
  [pscustomobject]@{Id='openclawGateway'; Name='gateway fixture'}
)
$sourceHead = 'a'*40
function Get-TaskHealth {
  param([object]$Spec)
  [void]$script:calls.Add('task:' + $Spec.Id)
  [pscustomobject]@{present=($Spec.Id -ne 'watchdog');actionCanonical=$true;authorityCanonical=($Spec.Id -ne 'openclawGateway');state='Ready'}
}
function Get-BackendFreshnessHealth {
  param([string]$ExpectedSourceHead,[object]$BackendTask)
  if ($ExpectedSourceHead -cne ('a'*40) -or -not $BackendTask.present) { throw 'FIXTURE_BACKEND_IDENTITY' }
  [void]$script:calls.Add('backend-owner-proof')
  [pscustomobject]@{healthy=$script:fresh}
}
function Start-ScheduledTask {
  param([string]$TaskName)
  [void]$script:calls.Add('start:' + $TaskName)
}
function Assert-Case([string]$Mode,[bool]$Fresh,[string]$Expected,[bool]$Skipped) {
  $script:calls = [Collections.Generic.List[string]]::new()
  $script:fresh = $Fresh
  . $part
  if (($script:calls -join '|') -cne $Expected) { throw ('CENSUS_ORDER:' + ($script:calls -join '|')) }
  if ($after.Count -ne 4 -or $backendRestartSkippedAsCurrent -ne $Skipped) { throw 'CENSUS_OUTPUT_CHANGED' }
  if ($Mode -eq 'Inspect' -and ($before.Count -ne 0 -or $startedTasks.Count -ne 0)) { throw 'INSPECT_MUTATION' }
  if ($Mode -eq 'Recover' -and $before.Count -ne 4) { throw 'RECOVER_CENSUS_MISSING' }
}
$census='task:watchdog|task:mailbox|task:backend|task:openclawGateway'
Assert-Case 'Inspect' $true $census $false
Assert-Case 'Recover' $true ($census+'|backend-owner-proof|start:mailbox fixture|'+$census) $true
Assert-Case 'Recover' $false ($census+'|backend-owner-proof|start:mailbox fixture|start:backend fixture|'+$census) $false
'RECOVERY_MESH_CENSUS_FIXTURE_PASS_3_OF_3'
`.replace('__SLICE__',encoded);
  const powershell='C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
  const result=spawnSync(powershell,['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(harness,'utf16le').toString('base64')],{
    shell:false,windowsHide:true,encoding:'utf8',timeout:15000,maxBuffer:8192,
  });
  assert.equal(result.error,undefined);
  assert.equal(result.status,0,(result.stderr||'').slice(0,600));
  assert.equal(result.stdout.trim(),'RECOVERY_MESH_CENSUS_FIXTURE_PASS_3_OF_3');
});
