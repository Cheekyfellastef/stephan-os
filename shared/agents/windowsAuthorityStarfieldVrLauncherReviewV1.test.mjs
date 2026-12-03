import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  WINDOWS_AUTHORITY_STARFIELD_VR_LAUNCHER_PATHS_V1,
  analyzeWindowsAuthorityStarfieldVrLauncherReviewV1,
} from './windowsAuthorityStarfieldVrLauncherReviewV1.mjs';

const repository = 'Cheekyfellastef/stephan-os';
const sourceHead = 'a'.repeat(40);
const path = WINDOWS_AUTHORITY_STARFIELD_VR_LAUNCHER_PATHS_V1[0];

function gitBlobSha(content) {
  const bytes = Buffer.from(content, 'utf8');
  return createHash('sha1').update('blob ' + bytes.length + '\0', 'utf8').update(bytes).digest('hex');
}
function source(content, overrides = {}) {
  return {
    schemaVersion: 'stephanos.windows-authority-source.v1',
    repository,
    path,
    ref: sourceHead,
    exists: true,
    size: Buffer.byteLength(content, 'utf8'),
    blobSha: gitBlobSha(content),
    content,
    ...overrides,
  };
}
const analysis = {
  findings: [{ severity: 'P0', code: 'unsupported-high-risk-surface', path }],
  counts: { P0: 1, P1: 0, P2: 0 },
};
const currentLauncherForObservationFixture = await readFile(new URL('../../scripts/windows/launch-starfield-vr.ps1', import.meta.url), 'utf8');
function currentObservationHelper(name) {
  const start = currentLauncherForObservationFixture.indexOf('function ' + name + ' {');
  const end = currentLauncherForObservationFixture.indexOf('\nfunction ', start + 1);
  assert.ok(start >= 0 && end > start);
  return currentLauncherForObservationFixture.slice(start, end).trimEnd();
}
const cleanLauncher = [
  currentObservationHelper('Get-StarfieldGameObservation'),
  currentObservationHelper('Get-StarfieldDistributionObservation'),
  "$decisionScript = Join-Path $repositoryRoot 'scripts\\starfield-vr-launch-decision.mjs'",
  "$performanceModeScript = Join-Path $repositoryRoot 'scripts\\windows\\starfield-vr-performance-mode.ps1'",
  "$gamingResourceGovernorScript = Join-Path $repositoryRoot 'scripts\\windows\\run-vr-resource-governor.ps1'",
  "$powershellExecutable = Join-Path $PSHOME 'powershell.exe'",
  "'stephanos.starfield-vr-launch-profile.v1'",
  "'meta-air-link'",
  "if ($selectedProvider -notin @('mutar-openxr', 'vorpx', 'starfield2vr')) {",
  "  $profileBlockers += 'provider-not-allowlisted'",
  '}',
  "if ($selectedProvider -eq 'starfield2vr') {",
  '  $gameExecutableObservation = Get-StarfieldGameObservation -GameRoot $gameInstallationRoot',
  '  $gameDistributionObservation = Get-StarfieldDistributionObservation -GameRoot $gameInstallationRoot',
  '}',
  "Get-Process -Name 'OculusDash'",
  "Get-ItemPropertyValue -LiteralPath 'HKLM:\\SOFTWARE\\Khronos\\OpenXR\\1' -Name 'ActiveRuntime'",
  'Get-FileHash -LiteralPath $Path -Algorithm SHA256',
  '$metaClientPath = Resolve-MetaClient',
  '$airLinkActive = Test-AirLinkSessionActive',
  'if (-not $ReadinessOnly -and -not $airLinkActive -and $metaClientPath) {',
  '  Start-Process -FilePath $metaClientPath | Out-Null',
  '}',
  'try {',
  '  $observationsJson = $observations | ConvertTo-Json -Depth 10',
  '  [System.IO.File]::WriteAllText(',
  '    $observationsPath,',
  '    $observationsJson,',
  '    (New-Object System.Text.UTF8Encoding($false))',
  '  )',
  '  $decisionJson = & $NodeExecutablePath $decisionScript --profile $ProfilePath --observations $observationsPath 2>&1 | Out-String',
  '}',
  'catch {',
  "  Complete-BlockedLaunch -Blockers @('canonical-launch-decision-unreadable')",
  '}',
  '$expectedAction = switch ($selectedProvider) {',
  "  'mutar-openxr' { 'LAUNCH_MUTAR_OPENXR' }",
  "  'vorpx' { 'LAUNCH_VORPX' }",
  "  'starfield2vr' { 'LAUNCH_STARFIELD2VR' }",
  '}',
  'if ($decision.ok -and [string]$decision.action -ne $expectedAction) {',
  "  Complete-BlockedLaunch -Blockers @('launch-decision-provider-action-mismatch')",
  '}',
  'if ($ReadinessOnly) {',
  '  if (-not $decision.ok) { exit 2 }',
  '  exit 0',
  '}',
  'if (-not $decision.ok) {',
  "  Complete-BlockedLaunch -Blockers @('decision-blocked')",
  '}',
  'try {',
  "  $resourceGuardJson = & $powershellExecutable -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $gamingResourceGovernorScript -Action PrepareGaming -ProcessName 'Starfield' -ProfileName 'vr-maximum' 2>&1 | Out-String",
  '}',
  'catch {',
  "  Complete-BlockedLaunch -Blockers @('starfield-vr-gaming-resource-preflight-failed')",
  '}',
  '$launchExecutable = (Resolve-Path -LiteralPath $gameLaunchPath).Path',
  '$verifiedWorkingDirectory = [System.IO.Path]::GetDirectoryName($launchExecutable)',
  '$declaredWorkingDirectory = (Resolve-Path -LiteralPath $gameInstallationRoot).Path',
  'if (-not [string]::Equals(',
  '  $declaredWorkingDirectory,',
  '  $verifiedWorkingDirectory,',
  '  [System.StringComparison]::OrdinalIgnoreCase',
  ')) {',
  "  Complete-BlockedLaunch -Blockers @('game-installation-root-not-bound-to-launch-executable')",
  '}',
  '$workingDirectory = $verifiedWorkingDirectory',
  "$performanceMode = $null",
  "if ($decision.action -eq 'LAUNCH_MUTAR_OPENXR') {",
  '  try {',
  '    $performanceJson = & $powershellExecutable -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $performanceModeScript -Action Enter -WorkspaceRoot $workspaceRoot -GameRoot $workingDirectory -Provider $selectedProvider -ProfilePath ([string]$profileObservation.path) -ProfileSha256 ([string]$profileObservation.sha256) -LaunchSessionId $launchSessionId -SourceHead $sourceHead 2>&1 | Out-String',
  '    $performanceMode = $performanceJson.Trim() | ConvertFrom-Json',
  '  }',
  '  catch {',
  "    Complete-BlockedLaunch -Blockers @('starfield-vr-performance-mode-enter-failed')",
  '  }',
  '}',
  "if ($decision.action -eq 'LAUNCH_VORPX') {",
  '  $companionExecutable = (Resolve-Path -LiteralPath $companionExecutablePath).Path',
  '  $companionProcess = Start-Process -FilePath $companionExecutable -PassThru',
  '}',
  'try {',
  '  $gameProcess = Start-Process -FilePath $launchExecutable -WorkingDirectory $workingDirectory -PassThru',
  '}',
  'catch {',
  '  if ($performanceMode -and $performanceMode.sessionPath) {',
  '    & $powershellExecutable -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $performanceModeScript -Action Restore -SessionPath ([string]$performanceMode.sessionPath) | Out-Null',
  '  }',
  "  Complete-BlockedLaunch -Blockers @('starfield-vr-game-launch-failed')",
  '}',
  'if ($performanceMode -and $performanceMode.sessionPath) {',
  '  try {',
  '    $guardianJson = & $powershellExecutable -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $performanceModeScript -Action StartGuard -SessionPath ([string]$performanceMode.sessionPath) -GameProcessId ([int]$gameProcess.Id) 2>&1 | Out-String',
  '  }',
  '  catch {',
  '    try {',
  '      & $powershellExecutable -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $performanceModeScript -Action Restore -SessionPath ([string]$performanceMode.sessionPath) | Out-Null',
  '    } catch {}',
  "    Complete-BlockedLaunch -Blockers @('starfield-vr-telemetry-guardian-start-failed')",
  '  }',
  '}',
  "$message = 'Nothing was changed and flat Starfield was not started.'",
].join('\n');

function input(content = cleanLauncher, overrides = {}) {
  return {
    repository,
    sourceHead,
    analysis,
    sources: [source(content)],
    ...overrides,
  };
}

test('clean exact Starfield launcher escalation is specialist eligible and clean', () => {
  const result = analyzeWindowsAuthorityStarfieldVrLauncherReviewV1(input());
  assert.equal(result.eligible, true);
  assert.equal(result.clean, true, JSON.stringify(result.findings));
  assert.deepEqual(result.reviewedPaths, [path]);
  assert.equal(result.finalVerdict, 'WINDOWS_AUTHORITY_STARFIELD_VR_LAUNCHER_SPECIALIST_CLEAN');
});

test('fourth-provider review rejects aliasing, inert gates and widened observation paths', () => {
  for (const [before, after, code] of [
    ["'starfield2vr' { 'LAUNCH_STARFIELD2VR' }", "'starfield2vr' { 'LAUNCH_MUTAR_OPENXR' }", 'starfield-launcher-provider-action-map-invalid'],
    ["if ($selectedProvider -notin @('mutar-openxr', 'vorpx', 'starfield2vr')) {", "# if ($selectedProvider -notin @('mutar-openxr', 'vorpx', 'starfield2vr')) {\nif ($false) {", 'starfield-launcher-provider-allowlist-not-executable'],
    ["if ($decision.ok -and [string]$decision.action -ne $expectedAction) {", "# if ($decision.ok -and [string]$decision.action -ne $expectedAction) {\nif ($false) {", 'starfield-launcher-provider-action-gate-missing'],
    ["if ($selectedProvider -eq 'starfield2vr') {", 'if ($false) {', 'starfield-launcher-game-observation-not-bound'],
    ["$gamePath = Join-Path $GameRoot 'Starfield.exe'", "$gamePath = Join-Path $GameRoot 'arbitrary.exe'", 'starfield-launcher-game-observation-estate-not-closed'],
    ["$manifestItem.Length -gt 1048576", '$manifestItem.Length -gt 1073741824', 'starfield-launcher-game-observation-estate-not-closed'],
  ]) {
    assert.ok(cleanLauncher.includes(before), before);
    const result = analyzeWindowsAuthorityStarfieldVrLauncherReviewV1(input(cleanLauncher.replace(before, after)));
    assert.equal(result.clean, false, before);
    assert.ok(result.findings.some((finding) => finding.code === code), JSON.stringify(result.findings));
  }
});

test('current Meta Air Link isolation helper must set the compatibility disable flag to one', async () => {
  const content = (await readFile(new URL('../../scripts/windows/launch-starfield-vr.ps1', import.meta.url), 'utf8'))
    .replace(/\r\n/g, '\n');
  const current = analyzeWindowsAuthorityStarfieldVrLauncherReviewV1(input(content));
  assert.equal(current.clean, true, JSON.stringify(current.findings));
  const disabled = content.replace(
    "SetEnvironmentVariable($virtualDesktopOculusCompatibilityDisableEnvironment, '1', 'Process')",
    "SetEnvironmentVariable($virtualDesktopOculusCompatibilityDisableEnvironment, '0', 'Process')",
  );
  assert.notEqual(disabled, content);
  const result = analyzeWindowsAuthorityStarfieldVrLauncherReviewV1(input(disabled));
  assert.equal(result.clean, false);
  assert.ok(result.findings.some((item) => item.code === 'starfield-launcher-process-estate-not-closed'));
});

test('wrong or widened escalation estate is not eligible', () => {
  assert.equal(analyzeWindowsAuthorityStarfieldVrLauncherReviewV1({
    ...input(),
    analysis: { findings: [{ severity: 'P0', code: 'unsupported-high-risk-surface', path: 'scripts/windows/other.ps1' }] },
  }).eligible, false);
  assert.equal(analyzeWindowsAuthorityStarfieldVrLauncherReviewV1({
    ...input(),
    analysis: { findings: [...analysis.findings, ...analysis.findings] },
  }).eligible, false);
});

test('wrong-head or malformed source evidence fails closed', () => {
  const bad = source(cleanLauncher, { ref: 'b'.repeat(40) });
  const result = analyzeWindowsAuthorityStarfieldVrLauncherReviewV1(input(cleanLauncher, { sources: [bad] }));
  assert.equal(result.eligible, true);
  assert.equal(result.clean, false);
  assert.ok(result.findings.some((item) => item.code === 'windows-authority-source-evidence-invalid'));
});

test('BOM regression and dynamic authority are rejected', () => {
  const hostile = cleanLauncher + '\n' +
    '$observations | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath $observationsPath -Encoding UTF8\n' +
    'Invoke-Expression $payload\n';
  const result = analyzeWindowsAuthorityStarfieldVrLauncherReviewV1(input(hostile));
  assert.equal(result.clean, false);
  assert.ok(result.findings.some((item) => item.code === 'starfield-launcher-observation-bom-regression'));
  assert.ok(result.findings.some((item) => item.code === 'starfield-launcher-dynamic-execution-forbidden'));
});

test('literal direct game launch, downloads and system authority are rejected', () => {
  const hostile = cleanLauncher + '\n' +
    "Start-Process -FilePath 'C:\\Games\\Starfield.exe'\n" +
    'Invoke-WebRequest https://example.invalid/mod.zip\n' +
    "Register-ScheduledTask -TaskName 'x'\n";
  const result = analyzeWindowsAuthorityStarfieldVrLauncherReviewV1(input(hostile));
  assert.equal(result.clean, false);
  assert.ok(result.findings.some((item) => item.code === 'starfield-launcher-direct-game-path-forbidden'));
  assert.ok(result.findings.some((item) => item.code === 'starfield-launcher-download-install-authority-forbidden'));
  assert.ok(result.findings.some((item) => item.code === 'starfield-launcher-system-authority-forbidden'));
});

test('comment, string and dead-code copies cannot satisfy the executable decision gate', () => {
  const gate = [
    'if (-not $decision.ok) {',
    "  Complete-BlockedLaunch -Blockers @('decision-blocked')",
    '}',
  ].join('\n');

  const commentOnly = cleanLauncher.replace(gate, [
    '# if (-not $decision.ok) {',
    "Complete-BlockedLaunch -Blockers @('decision-blocked')",
    '# }',
  ].join('\n'));
  const stringOnly = cleanLauncher.replace(gate, [
    "$decoy = 'if (-not $decision.ok)'",
    "Complete-BlockedLaunch -Blockers @('decision-blocked')",
  ].join('\n'));
  const deadCode = cleanLauncher.replace(gate, [
    'if ($false) {',
    '  if (-not $decision.ok) {',
    "    Complete-BlockedLaunch -Blockers @('decision-blocked')",
    '  }',
    '}',
  ].join('\n'));

  for (const candidate of [commentOnly, stringOnly, deadCode]) {
    const result = analyzeWindowsAuthorityStarfieldVrLauncherReviewV1(input(candidate));
    assert.equal(result.clean, false);
    assert.ok(result.findings.some((item) => item.code === 'starfield-launcher-decision-gate-not-executable'));
  }
});

test('variable-backed extra process start is rejected by the closed process estate', () => {
  const hostile = cleanLauncher + '\n' +
    "$flat = Join-Path $gameInstallationRoot 'Starfield.exe'\n" +
    'Start-Process -FilePath $flat\n';
  const result = analyzeWindowsAuthorityStarfieldVrLauncherReviewV1(input(hostile));
  assert.equal(result.clean, false);
  assert.ok(result.findings.some((item) => item.code === 'starfield-launcher-process-estate-not-closed'));
});

test('MutaR performance helper authority stays exact and depth-bound', () => {
  const movedEnter = cleanLauncher.replace(
    '  try {\n    $performanceJson = & $powershellExecutable -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $performanceModeScript -Action Enter -WorkspaceRoot $workspaceRoot -GameRoot $workingDirectory -Provider $selectedProvider -ProfilePath ([string]$profileObservation.path) -ProfileSha256 ([string]$profileObservation.sha256) -LaunchSessionId $launchSessionId -SourceHead $sourceHead 2>&1 | Out-String',
    '  $performanceJson = & $powershellExecutable -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $performanceModeScript -Action Enter -WorkspaceRoot $workspaceRoot -GameRoot $workingDirectory -Provider $selectedProvider -ProfilePath ([string]$profileObservation.path) -ProfileSha256 ([string]$profileObservation.sha256) -LaunchSessionId $launchSessionId -SourceHead $sourceHead 2>&1 | Out-String\n  try {',
  );
  const widenedGuardian = cleanLauncher.replace(
    '$guardianJson = & $powershellExecutable -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $performanceModeScript -Action StartGuard -SessionPath ([string]$performanceMode.sessionPath) -GameProcessId ([int]$gameProcess.Id) 2>&1 | Out-String',
    '$guardianJson = & $powershellExecutable -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $performanceModeScript -Action Guard -SessionPath ([string]$performanceMode.sessionPath) -GameProcessId ([int]$gameProcess.Id) 2>&1 | Out-String',
  );
  const movedResult = analyzeWindowsAuthorityStarfieldVrLauncherReviewV1(input(movedEnter));
  const guardianResult = analyzeWindowsAuthorityStarfieldVrLauncherReviewV1(input(widenedGuardian));
  assert.equal(movedResult.clean, false);
  assert.ok(movedResult.findings.some((item) => item.code === 'starfield-launcher-performance-enter-not-bounded'));
  assert.ok(movedResult.findings.some((item) => item.code === 'starfield-launcher-call-operator-estate-not-closed'));
  assert.equal(guardianResult.clean, false);
  assert.ok(guardianResult.findings.some((item) => item.code === 'starfield-launcher-performance-guardian-not-bounded'));
  assert.ok(guardianResult.findings.some((item) => item.code === 'starfield-launcher-call-operator-estate-not-closed'));
});

test('performance authority requires the actual MutaR, failure-path and session guards', () => {
  const unconditionalEnter = cleanLauncher.replace(
    "if ($decision.action -eq 'LAUNCH_MUTAR_OPENXR') {",
    'if ($true) {',
  );
  const unrelatedRestore = cleanLauncher.replace(
    'catch {\n  if ($performanceMode -and $performanceMode.sessionPath) {\n    & $powershellExecutable -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $performanceModeScript -Action Restore -SessionPath ([string]$performanceMode.sessionPath) | Out-Null',
    "catch {\n  if ($true) {\n    & $powershellExecutable -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $performanceModeScript -Action Restore -SessionPath ([string]$performanceMode.sessionPath) | Out-Null",
  );
  const unconditionalGuardian = cleanLauncher.replace(
    'if ($performanceMode -and $performanceMode.sessionPath) {\n  try {\n    $guardianJson = & $powershellExecutable',
    'if ($true) {\n  try {\n    $guardianJson = & $powershellExecutable',
  );

  const enterResult = analyzeWindowsAuthorityStarfieldVrLauncherReviewV1(input(unconditionalEnter));
  const restoreResult = analyzeWindowsAuthorityStarfieldVrLauncherReviewV1(input(unrelatedRestore));
  const guardianResult = analyzeWindowsAuthorityStarfieldVrLauncherReviewV1(input(unconditionalGuardian));

  assert.equal(enterResult.clean, false);
  assert.ok(enterResult.findings.some((item) => item.code === 'starfield-launcher-performance-enter-not-bounded'));
  assert.equal(restoreResult.clean, false);
  assert.ok(restoreResult.findings.some((item) => item.code === 'starfield-launcher-performance-restore-not-bounded'));
  assert.equal(guardianResult.clean, false);
  assert.ok(guardianResult.findings.some((item) => item.code === 'starfield-launcher-performance-guardian-not-bounded'));
});

test('performance command bindings cannot be reassigned after their reviewed assignments', () => {
  const helperRebind = cleanLauncher + "\n$performanceModeScript = $env:STEPHANOS_PERF_SCRIPT";
  const hostRebind = cleanLauncher + "\n$powershellExecutable = $env:COMSPEC";
  const setVariableRebind = cleanLauncher + "\nSet-Variable -Name performanceModeScript -Value $env:STEPHANOS_PERF_SCRIPT";

  const helperResult = analyzeWindowsAuthorityStarfieldVrLauncherReviewV1(input(helperRebind));
  const hostResult = analyzeWindowsAuthorityStarfieldVrLauncherReviewV1(input(hostRebind));
  const setVariableResult = analyzeWindowsAuthorityStarfieldVrLauncherReviewV1(input(setVariableRebind));

  assert.equal(helperResult.clean, false);
  assert.ok(helperResult.findings.some((item) => item.code === 'starfield-launcher-performance-mode-binding-not-immutable'));
  assert.equal(hostResult.clean, false);
  assert.ok(hostResult.findings.some((item) => item.code === 'starfield-launcher-powershell-binding-not-immutable'));
  assert.equal(setVariableResult.clean, false);
  assert.ok(setVariableResult.findings.some((item) => item.code === 'starfield-launcher-performance-mode-binding-not-immutable'));
});

test('StartGuard remains bound to the reviewed helper, action, session and game PID', () => {
  const reviewedCall = '$guardianJson = & $powershellExecutable -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $performanceModeScript -Action StartGuard -SessionPath ([string]$performanceMode.sessionPath) -GameProcessId ([int]$gameProcess.Id) 2>&1 | Out-String';
  const arbitraryScript = cleanLauncher.replace(
    reviewedCall,
    '$guardianJson = & $powershellExecutable -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $env:EVIL -Action StartGuard -SessionPath ([string]$performanceMode.sessionPath) -GameProcessId ([int]$gameProcess.Id) 2>&1 | Out-String',
  );
  const wrongAction = cleanLauncher.replace(
    reviewedCall,
    '$guardianJson = & $powershellExecutable -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $performanceModeScript -Action Guard -SessionPath ([string]$performanceMode.sessionPath) -GameProcessId ([int]$gameProcess.Id) 2>&1 | Out-String',
  );
  const wrongPid = cleanLauncher.replace(
    reviewedCall,
    '$guardianJson = & $powershellExecutable -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $performanceModeScript -Action StartGuard -SessionPath ([string]$performanceMode.sessionPath) -GameProcessId ([int]$env:PID) 2>&1 | Out-String',
  );

  for (const candidate of [arbitraryScript, wrongAction, wrongPid]) {
    const result = analyzeWindowsAuthorityStarfieldVrLauncherReviewV1(input(candidate));
    assert.equal(result.clean, false);
    assert.ok(result.findings.some((item) => [
      'starfield-launcher-performance-guardian-not-bounded',
      'starfield-launcher-call-operator-estate-not-closed',
    ].includes(item.code)));
  }
});

test('extra call-operator process invocation is rejected', () => {
  const hostile = cleanLauncher + '\n' +
    "$flat = Join-Path $gameInstallationRoot 'Starfield.exe'\n" +
    '& $flat\n';
  const result = analyzeWindowsAuthorityStarfieldVrLauncherReviewV1(input(hostile));
  assert.equal(result.clean, false);
  assert.ok(result.findings.some((item) => item.code === 'starfield-launcher-call-operator-estate-not-closed'));
});

// These mutations use the actual current launcher, not a synthetic old helper.
test('current telemetry helper rejects altered process, restoration and child environment contracts', async () => {
  const current = (await readFile(new URL('../../scripts/windows/launch-starfield-vr.ps1', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
  for (const [before, after] of [
    ["'XR_API_LAYER_PATH', $layerPath, 'Process'", "'XR_API_LAYER_PATH', $layerPath, 'Machine'"],
    ["SetEnvironmentVariable($name, $previous[$name], 'Process')", "SetEnvironmentVariable($name, 'changed', 'Process')"],
    ["$VisualTelemetry.capabilities.modifiesFrameData -ne $false", "$VisualTelemetry.capabilities.modifiesFrameData -eq $false"],
    ["return Start-Process -FilePath", "return Start-Process -Verb RunAs -FilePath"],
    ["'STEPHANOS_VR_TELEMETRY_GAME_ID', $gameId, 'Process'", "'PATH', $gameId, 'Process'"],
  ]) {
    const hostile = current.replace(before, after);
    assert.notEqual(hostile, current, before);
    assert.equal(analyzeWindowsAuthorityStarfieldVrLauncherReviewV1(input(hostile)).clean, false, before);
  }
  const extra = current + "\n[Environment]::SetEnvironmentVariable('PATH', 'changed', 'Process')\n";
  assert.equal(analyzeWindowsAuthorityStarfieldVrLauncherReviewV1(input(extra)).clean, false);
});

test('current read-head observation does not admit rebound Git applications or different commands', async () => {
  const current = (await readFile(new URL('../../scripts/windows/launch-starfield-vr.ps1', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
  for (const hostile of [
    current.replace("Get-Command -Name 'git.exe'", "Get-Command -Name 'powershell.exe'"),
    current.replace('rev-parse HEAD 2>', 'status --porcelain 2>'),
    current + "\n$gitCommand = $env:EVIL\n",
    current + "\nSet-Variable -Name gitCommand -Value $env:EVIL\n",
    current.replace("$sourceHead = if ([string]$env:STEPHANOS_SOURCE_HEAD -match '^[a-fA-F0-9]{40}$') {", 'function Hidden-Observation {\n' + "$sourceHead = if ([string]$env:STEPHANOS_SOURCE_HEAD -match '^[a-fA-F0-9]{40}$') {") + '\n}\n',
  ]) assert.equal(analyzeWindowsAuthorityStarfieldVrLauncherReviewV1(input(hostile)).clean, false);
});
