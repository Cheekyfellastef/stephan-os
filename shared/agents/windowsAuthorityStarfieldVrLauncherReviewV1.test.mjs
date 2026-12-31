import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  WINDOWS_AUTHORITY_STARFIELD_VR_LAUNCHER_PATHS_V1,
  analyzeWindowsAuthorityStarfieldVrLauncherReviewV1,
  WINDOWS_AUTHORITY_STARFIELD_VR_FOUR_CARD_PATHS_V1,
  WINDOWS_AUTHORITY_STARFIELD_VR_FOUR_CARD_SOURCE_PATHS_V1,
  WINDOWS_AUTHORITY_STARFIELD_VR_FOUR_CARD_BLOBS_V1,
  analyzeWindowsAuthorityStarfieldVrFourCardReviewV1,
  WINDOWS_AUTHORITY_STARFIELD_PAIRED_PATHS_V1,
  WINDOWS_AUTHORITY_STARFIELD_PAIRED_SOURCE_PATHS_V1,
  WINDOWS_AUTHORITY_STARFIELD_PAIRED_BLOBS_V1,
  WINDOWS_AUTHORITY_STARFIELD_PRELAUNCH_PATHS_V1,
  WINDOWS_AUTHORITY_STARFIELD_PRELAUNCH_SOURCE_PATHS_V1,
  WINDOWS_AUTHORITY_STARFIELD_PRELAUNCH_BLOBS_V1,
  WINDOWS_AUTHORITY_STARFIELD_RECOVERY_SUPPORT_PATHS_V1,
  WINDOWS_AUTHORITY_STARFIELD_RECOVERY_SUPPORT_SOURCE_PATHS_V1,
  WINDOWS_AUTHORITY_STARFIELD_RECOVERY_SUPPORT_BLOBS_V1,
  analyzeWindowsAuthorityStarfieldPairedReviewV1,
} from './windowsAuthorityStarfieldVrLauncherReviewV1.mjs';
import { analyzeWindowsAuthoritySpecialistReview } from './windowsAuthoritySpecialistReviewV1.mjs';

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
const cleanLauncher = [
  "$decisionScript = Join-Path $repositoryRoot 'scripts\\starfield-vr-launch-decision.mjs'",
  "$performanceModeScript = Join-Path $repositoryRoot 'scripts\\windows\\starfield-vr-performance-mode.ps1'",
  "$gamingResourceGovernorScript = Join-Path $repositoryRoot 'scripts\\windows\\run-vr-resource-governor.ps1'",
  "$powershellExecutable = Join-Path $PSHOME 'powershell.exe'",
  "'stephanos.starfield-vr-launch-profile.v1'",
  "'meta-air-link'",
  "@('mutar-openxr', 'vorpx')",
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

test('legacy Meta Air Link isolation helper must set the compatibility disable flag to one', async () => {
  const content = (await readFile(new URL('./fixtures/starfield-vr-four-card-3550/launch-starfield-vr-legacy-main9867.ps1.txt', import.meta.url), 'utf8'))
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

// These mutations preserve the exact historical launcher reviewed by the legacy profile.
test('legacy telemetry helper rejects altered process, restoration and child environment contracts', async () => {
  const current = (await readFile(new URL('./fixtures/starfield-vr-four-card-3550/launch-starfield-vr-legacy-main9867.ps1.txt', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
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

test('legacy read-head observation does not admit rebound Git applications or different commands', async () => {
  const current = (await readFile(new URL('./fixtures/starfield-vr-four-card-3550/launch-starfield-vr-legacy-main9867.ps1.txt', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
  for (const hostile of [
    current.replace("Get-Command -Name 'git.exe'", "Get-Command -Name 'powershell.exe'"),
    current.replace('rev-parse HEAD 2>', 'status --porcelain 2>'),
    current + "\n$gitCommand = $env:EVIL\n",
    current + "\nSet-Variable -Name gitCommand -Value $env:EVIL\n",
    current.replace("$sourceHead = if ([string]$env:STEPHANOS_SOURCE_HEAD -match '^[a-fA-F0-9]{40}$') {", 'function Hidden-Observation {\n' + "$sourceHead = if ([string]$env:STEPHANOS_SOURCE_HEAD -match '^[a-fA-F0-9]{40}$') {") + '\n}\n',
  ]) assert.equal(analyzeWindowsAuthorityStarfieldVrLauncherReviewV1(input(hostile)).clean, false);
});

// Inert copies of the complete consumer source keep qualification-only CI
// independent of production files that have deliberately not merged yet.
const fourCardFixtures = new Map(await Promise.all(WINDOWS_AUTHORITY_STARFIELD_VR_FOUR_CARD_SOURCE_PATHS_V1.map(async path => [path,
  await readFile(new URL('./fixtures/starfield-vr-four-card-3550/' + path.split('/').at(-1) + '.txt', import.meta.url), 'utf8'),
])));
const fourCardBase = 'b'.repeat(40);
function fourCardSource(path, content = fourCardFixtures.get(path), ref = sourceHead) {
  return { schemaVersion: 'stephanos.windows-authority-source.v1', repository, path, ref,
    exists: true, size: Buffer.byteLength(content), blobSha: gitBlobSha(content), content };
}
function fourCardInput() {
  return {
    repository, prNumber: 3550, branch: 'starfield/paired-owner-integration', sourceHead, baseSha: fourCardBase,
    analysis: {
      schemaVersion: 'stephanos.independent-security-analysis.v1', verdict: 'findings',
      findings: WINDOWS_AUTHORITY_STARFIELD_VR_FOUR_CARD_PATHS_V1.map(path => ({ severity: 'P0', code: 'unsupported-high-risk-surface', path })),
      counts: { P0: 4, P1: 0, P2: 0 },
    },
    lineageEvidence: {
      schemaVersion: 'stephanos.windows-authority-reconciliation-lineage.v1', repository,
      sourceHead, sourceCommitSha: sourceHead, baseSha: fourCardBase,
      liveMainBeforeSha: fourCardBase, liveMainAfterSha: fourCardBase, parents: [fourCardBase],
      comparison: { status: 'ahead', aheadBy: 2, behindBy: 0, baseCommitSha: fourCardBase, mergeBaseCommitSha: fourCardBase },
    },
    sources: WINDOWS_AUTHORITY_STARFIELD_VR_FOUR_CARD_SOURCE_PATHS_V1.map(path => fourCardSource(path)),
  };
}
function fourCardMutatedSource(path, before, after) {
  const candidate = fourCardInput();
  const original = fourCardFixtures.get(path);
  const changed = original.replace(before, after);
  assert.notEqual(changed, original, 'Mutation must change the actual fixture: ' + before);
  candidate.sources = candidate.sources.map(row => row.path === path ? fourCardSource(path, changed) : row);
  return candidate;
}
function assertFourCardRefused(candidate, namedCode = '') {
  const result = analyzeWindowsAuthorityStarfieldVrFourCardReviewV1(candidate);
  assert.equal(result.clean, false);
  assert.deepEqual(result.proofRefs, []);
  for (const field of ['sourceMutationAllowed', 'mergeAuthority', 'runtimeMutationAllowed',
    'providerQualificationAuthority', 'qualifiedReviewerEnrollmentAuthority', 'nativeDeviceCommissioned']) assert.equal(result[field], false, field);
  if (namedCode) assert.ok(result.findings.some(row => row.code === namedCode), JSON.stringify(result.findings));
  return result;
}

test('four-card profile reviews all nine immutable sources and grants only source-review evidence', () => {
  const candidate = fourCardInput();
  const result = analyzeWindowsAuthorityStarfieldVrFourCardReviewV1(candidate);
  assert.equal(result.eligible, true);
  assert.equal(result.clean, true, JSON.stringify(result.findings));
  assert.equal(result.proofRefs.length, 9);
  assert.deepEqual(result.reviewedPaths, WINDOWS_AUTHORITY_STARFIELD_VR_FOUR_CARD_SOURCE_PATHS_V1);
  for (const row of candidate.sources) assert.equal(row.blobSha, WINDOWS_AUTHORITY_STARFIELD_VR_FOUR_CARD_BLOBS_V1[row.path], row.path);
  for (const field of ['sourceMutationAllowed', 'mergeAuthority', 'runtimeMutationAllowed',
    'providerQualificationAuthority', 'qualifiedReviewerEnrollmentAuthority', 'nativeDeviceCommissioned']) assert.equal(result[field], false, field);
  assert.equal(analyzeWindowsAuthoritySpecialistReview(candidate).finalVerdict, result.finalVerdict);
});

test('four-card planning requests the complete delegated estate without a partial proof', () => {
  const candidate = fourCardInput();
  candidate.sources = [];
  const result = assertFourCardRefused(candidate, 'starfield-four-card-source-estate-invalid');
  assert.equal(result.eligible, true);
  assert.equal(result.reviewedPaths.length, 9);
  const routed = analyzeWindowsAuthoritySpecialistReview(candidate);
  assert.deepEqual(routed.reviewedPaths, result.reviewedPaths);
  assert.deepEqual(routed.proofRefs, []);
});

test('four-card review binds the current authenticated head/base instead of a historical commit pair', () => {
  const candidate = fourCardInput();
  candidate.sourceHead = 'c'.repeat(40); candidate.baseSha = 'd'.repeat(40);
  candidate.sources.forEach(row => { row.ref = candidate.sourceHead; });
  Object.assign(candidate.lineageEvidence, { sourceHead: candidate.sourceHead, sourceCommitSha: candidate.sourceHead,
    baseSha: candidate.baseSha, liveMainBeforeSha: candidate.baseSha, liveMainAfterSha: candidate.baseSha, parents: [candidate.baseSha] });
  Object.assign(candidate.lineageEvidence.comparison, { baseCommitSha: candidate.baseSha, mergeBaseCommitSha: candidate.baseSha });
  const result = analyzeWindowsAuthorityStarfieldVrFourCardReviewV1(candidate);
  assert.equal(result.clean, true, JSON.stringify(result.findings));
  assert.ok(result.proofRefs.every(ref => ref.includes('@' + candidate.sourceHead + '#')));
});

test('four-card qualification cannot consume its own bootstrap P0 or another Windows surface', () => {
  for (const extra of [
    { severity: 'P0', code: 'approval-boundary-v2-self-change-requires-qualified-review', path: 'shared/agents/windowsAuthoritySpecialistReviewV1.mjs' },
    { severity: 'P0', code: 'unsupported-high-risk-surface', path: 'scripts/windows/run-sovereign-commander-hidden.ps1' },
  ]) {
    const candidate = fourCardInput();
    candidate.analysis.findings.push(extra); candidate.analysis.counts.P0 += 1;
    assert.equal(assertFourCardRefused(candidate).eligible, false);
    assert.equal(analyzeWindowsAuthoritySpecialistReview(candidate).clean, false);
  }
});

test('four-card route rejects other owners, scalar coercion and contradictory analysis', () => {
  for (const mutate of [
    c => { c.repository = 'other/stephan-os'; }, c => { c.prNumber = '3550'; }, c => { c.prNumber = 3551; },
    c => { c.branch = 'fix/starfield-vr-specialist-composition-v1'; }, c => { c.branch += ' '; },
    c => { c.sourceHead = ['a'.repeat(40)]; }, c => { c.sourceHead = 'A'.repeat(40); }, c => { c.baseSha = c.sourceHead; },
    c => { c.analysis.verdict = 'clean'; }, c => { c.analysis.clean = true; }, c => { c.analysis.counts.P0 = '4'; },
    c => { c.analysis.schemaVersion = 'untrusted-lookalike'; },
    c => { c.analysis.counts.P1 = 1; }, c => { c.analysis.counts.extra = 0; },
    c => { c.analysis.findings[0].severity = ['P0']; }, c => { c.analysis.findings[0].code = ['unsupported-high-risk-surface']; },
    c => { c.analysis.findings[0].path = [c.analysis.findings[0].path]; },
    c => { c.analysis.findings[0].path += ' '; }, c => { c.analysis.findings[1].path = c.analysis.findings[0].path; },
    c => { c.analysis.findings[0].code = 'approval-boundary-v2-self-change-requires-qualified-review'; },
  ]) {
    const candidate = fourCardInput(); mutate(candidate);
    assert.equal(assertFourCardRefused(candidate).eligible, false);
  }
});

test('four-card lineage refuses stale main, wrong commit, behind/diverged or inherited evidence', () => {
  for (const mutate of [
    c => { c.lineageEvidence.liveMainAfterSha = 'c'.repeat(40); },
    c => { c.lineageEvidence.liveMainBeforeSha = 'c'.repeat(40); },
    c => { c.lineageEvidence.sourceCommitSha = 'c'.repeat(40); },
    c => { c.lineageEvidence.baseSha = 'c'.repeat(40); },
    c => { c.lineageEvidence.comparison.mergeBaseCommitSha = 'c'.repeat(40); },
    c => { c.lineageEvidence.comparison.baseCommitSha = 'c'.repeat(40); },
    c => { c.lineageEvidence.comparison.status = 'diverged'; }, c => { c.lineageEvidence.comparison.behindBy = 1; },
    c => { c.lineageEvidence.comparison.aheadBy = '2'; }, c => { c.lineageEvidence.comparison.aheadBy = 0; },
    c => { c.lineageEvidence.parents = []; }, c => { c.lineageEvidence.parents = [c.sourceHead]; },
    c => { c.lineageEvidence = Object.create(c.lineageEvidence); },
  ]) {
    const candidate = fourCardInput(); mutate(candidate);
    assert.equal(assertFourCardRefused(candidate).eligible, false);
  }
});

test('four-card review never invokes evidence getters, proxy traps or coercion hooks', () => {
  let executed = 0;
  const trap = () => { executed += 1; throw new Error('untrusted code executed'); };
  const proxy = new Proxy({}, { get: trap, ownKeys: trap, getPrototypeOf: trap, getOwnPropertyDescriptor: trap });
  const revoked = Proxy.revocable({}, {}); revoked.revoke();
  for (const mutate of [
    () => proxy, () => revoked.proxy,
    c => { Object.defineProperty(c, 'prNumber', { get: trap }); return c; },
    c => { Object.defineProperty(c.analysis.findings[0], 'path', { get: trap }); return c; },
    c => { Object.defineProperty(c.sources[0], 'content', { get: trap }); return c; },
    c => { Object.defineProperty(c.sources, '0', { get: trap }); return c; },
    c => { c.sources[0] = proxy; return c; }, c => { c.lineageEvidence.comparison = proxy; return c; },
    c => { c.prNumber = { toString: trap }; return c; },
    c => { c.analysis.findings[0].severity = { toString: trap }; return c; },
    c => { c.sources = Object.assign([], c.sources); delete c.sources[2]; return c; },
    c => { c.lineageEvidence.self = c.lineageEvidence; return c; },
  ]) assertFourCardRefused(mutate(fourCardInput()));
  assert.equal(executed, 0);
});

test('routed four-card review rejects own and inherited finding getters before any sibling dispatch', () => {
  for (const field of ['path', 'severity', 'code']) {
    for (const inherited of [false, true]) {
      const candidate = fourCardInput();
      let executed = 0;
      const trap = () => { executed += 1; throw new Error('finding identity getter executed: ' + field); };
      const item = candidate.analysis.findings[0];
      if (inherited) {
        const prototype = {};
        Object.defineProperty(prototype, field, { get: trap, enumerable: true });
        delete item[field];
        Object.setPrototypeOf(item, prototype);
      } else Object.defineProperty(item, field, { get: trap, enumerable: true });
      let result;
      assert.doesNotThrow(() => { result = analyzeWindowsAuthoritySpecialistReview(candidate); });
      assert.equal(executed, 0);
      assert.equal(result.clean, false);
      assert.deepEqual(result.proofRefs, []);
    }
  }
});

test('routed four-card finding coercion cannot run code while unrelated extension accessors remain inert', () => {
  for (const field of ['path', 'severity', 'code']) {
    const candidate = fourCardInput();
    let executed = 0;
    candidate.analysis.findings[0][field] = { toString() { executed += 1; throw new Error('coercion executed'); } };
    let result;
    assert.doesNotThrow(() => { result = analyzeWindowsAuthoritySpecialistReview(candidate); });
    assert.equal(executed, 0);
    assert.equal(result.clean, false);
    assert.deepEqual(result.proofRefs, []);
  }
  // Existing callers may carry unconsumed presentation metadata. It cannot be
  // executed and must not disqualify the established historical launcher route.
  let extensionCalls = 0;
  const historical = input();
  historical.analysis = { ...analysis, findings: analysis.findings.map(row => ({ ...row })), metadata: {} };
  Object.defineProperty(historical.analysis.metadata, 'path', { get() { extensionCalls += 1; throw new Error('unrelated extension executed'); }, enumerable: true });
  Object.defineProperty(historical.analysis.findings[0], 'decoration', { get() { extensionCalls += 1; throw new Error('unrelated finding extension executed'); }, enumerable: true });
  const result = analyzeWindowsAuthoritySpecialistReview(historical);
  assert.equal(result.clean, true, JSON.stringify(result.findings));
  assert.equal(extensionCalls, 0);
});

test('routed review rejects inherited critical analysis claims before sibling access', () => {
  for (const field of ['findings', 'counts', 'verdict', 'clean']) {
    const candidate = fourCardInput();
    let calls = 0;
    const prototype = {};
    Object.defineProperty(prototype, field, { get() { calls += 1; throw new Error('inherited analysis ' + field); } });
    const own = { ...candidate.analysis };
    delete own[field];
    candidate.analysis = Object.assign(Object.create(prototype), own);
    let result;
    assert.doesNotThrow(() => { result = analyzeWindowsAuthoritySpecialistReview(candidate); });
    assert.equal(calls, 0);
    assert.equal(result.clean, false);
    assert.deepEqual(result.proofRefs, []);
  }
});

test('routed metadata alias cannot suppress later nested finding identity validation', () => {
  const candidate = fourCardInput();
  let calls = 0;
  Object.defineProperty(candidate.analysis.findings[0], 'path', {
    enumerable: true, get() { calls += 1; throw new Error('ALIASED_NESTED_FINDING_GETTER_EXECUTED'); },
  });
  candidate.analysis = { metadataAlias: candidate.analysis.findings, ...candidate.analysis };
  let result;
  assert.doesNotThrow(() => { result = analyzeWindowsAuthoritySpecialistReview(candidate); });
  assert.equal(calls, 0);
  assert.equal(result.clean, false);
  assert.deepEqual(result.proofRefs, []);
  assert.equal(result.finalVerdict, 'WINDOWS_AUTHORITY_SPECIALIST_UNTRUSTED_NESTED_EVIDENCE');
});

test('routed review refuses authority-array method overrides and critical identity coercion', () => {
  for (const kind of ['root-coercion', 'finding-map', 'finding-filter', 'aliased-finding-map', 'source-filter', 'source-blob-coercion',
    'inherited-count', 'lineage-source-getter', 'comparison-base-getter']) {
    const candidate = kind.startsWith('source') ? input() : fourCardInput();
    let calls = 0;
    const trap = () => { calls += 1; throw new Error(kind); };
    if (kind === 'root-coercion') candidate.sourceHead = { toString: trap };
    if (kind === 'finding-map') candidate.analysis.findings.map = trap;
    if (kind === 'finding-filter') candidate.analysis.findings.filter = trap;
    if (kind === 'aliased-finding-map') {
      candidate.analysis.findings.map = trap;
      candidate.analysis = { metadata: candidate.analysis.findings, ...candidate.analysis };
    }
    if (kind === 'source-filter') candidate.sources.filter = trap;
    if (kind === 'source-blob-coercion') candidate.sources[0].blobSha = { toString: trap };
    if (kind === 'inherited-count') {
      const prototype = {};
      Object.defineProperty(prototype, 'P0', { get: trap });
      candidate.analysis.counts = Object.assign(Object.create(prototype), { P1: 0, P2: 0 });
    }
    if (kind === 'lineage-source-getter') Object.defineProperty(candidate.lineageEvidence, 'sourceHead', { get: trap });
    if (kind === 'comparison-base-getter') Object.defineProperty(candidate.lineageEvidence.comparison, 'baseCommitSha', { get: trap });
    let result;
    assert.doesNotThrow(() => { result = analyzeWindowsAuthoritySpecialistReview(candidate); });
    assert.equal(calls, 0, kind);
    assert.equal(result.clean, false, kind);
    assert.deepEqual(result.proofRefs, [], kind);
  }
});

test('historical routed literal records may retain null prototypes and inert presentation metadata', () => {
  const candidate = input();
  candidate.analysis = { ...analysis, findings: analysis.findings.map(row => ({ ...row })), counts: { ...analysis.counts } };
  for (const record of [candidate, candidate.analysis, candidate.analysis.counts, candidate.analysis.findings[0], candidate.sources[0]]) {
    Object.setPrototypeOf(record, null);
  }
  let calls = 0;
  candidate.analysis.metadata = {};
  Object.defineProperty(candidate.analysis.metadata, 'caption', { get() { calls += 1; throw new Error('metadata getter'); } });
  const result = analyzeWindowsAuthoritySpecialistReview(candidate);
  assert.equal(result.clean, true, JSON.stringify(result.findings));
  assert.equal(calls, 0);
});

test('four-card review refuses incomplete, duplicated, extra and inconsistent source identity', () => {
  for (const mutate of [
    c => { c.sources.pop(); }, c => { c.sources[1] = { ...c.sources[0] }; },
    c => { c.sources.push(fourCardSource('scripts/unreviewed.mjs', 'anything')); },
    c => { c.sources[0].ref = 'c'.repeat(40); }, c => { c.sources[0].size += 1; },
    c => { c.sources[0].blobSha = 'f'.repeat(40); }, c => { c.sources[0].exists = 'true'; },
    c => { c.sources[0].repository = 'other/repo'; }, c => { c.sources[0].schemaVersion = 'lookalike'; },
    c => { c.sources[0].content = ''; c.sources[0].size = 0; c.sources[0].blobSha = gitBlobSha(''); },
    c => { c.sources[0].content = 'x'.repeat(256 * 1024 + 1); c.sources[0].size = Buffer.byteLength(c.sources[0].content); c.sources[0].blobSha = gitBlobSha(c.sources[0].content); },
  ]) { const candidate = fourCardInput(); mutate(candidate); assertFourCardRefused(candidate); }
});

test('every full source file is independently pinned even when an edit leaves semantic sentinels unchanged', () => {
  for (const path of WINDOWS_AUTHORITY_STARFIELD_VR_FOUR_CARD_SOURCE_PATHS_V1) {
    const candidate = fourCardInput();
    const changed = fourCardFixtures.get(path) + (path.endsWith('.ps1') ? '\n# source changed\n' : '\n// source changed\n');
    candidate.sources = candidate.sources.map(row => row.path === path ? fourCardSource(path, changed) : row);
    assertFourCardRefused(candidate, 'starfield-four-card-source-not-independently-reviewed');
  }
});

const splashPath = 'scripts/windows/launch-starfield-vr-with-splash.ps1';
const launcherPath = 'scripts/windows/launch-starfield-vr.ps1';
const slotPath = 'scripts/starfield-vr-provider-slot.mjs';
const updatesAdapterPath = 'scripts/starfield-vr-updates.mjs';
const updatesPolicyPath = 'shared/agents/starfieldVrUpdatesV1.mjs';
const launchPolicyPath = 'shared/agents/starfieldVrLaunchPolicy.mjs';
const nativeTestPath = 'scripts/windows/Test-StarfieldMonitorSplash.ps1';
const shortcutPath = 'scripts/windows/install-starfield-vr-desktop-shortcut.ps1';
const hostileFourCardChanges = [
  [splashPath, "$updatesScript = Join-Path $repositoryRoot 'scripts\\starfield-vr-updates.mjs'", '$updatesScript = $env:EVIL', 'starfield-four-card-splash-fixed-binding'],
  [splashPath, '$info.UseShellExecute = $false', '$info.UseShellExecute = $true', 'starfield-four-card-process-shell-disabled'],
  [splashPath, '$started = $Process.Start()', '$started = $Process.Start()\n        $other.Start()', 'starfield-four-card-splash-process-estate'],
  [splashPath, 'if ($started) { $splashOwnedChildren.Add($Process) }', 'if ($started) { }', 'starfield-four-card-process-owned-child'],
  [splashPath, 'try { [Console]::InputEncoding = $previousEncoding }', 'try { [Console]::InputEncoding = [Text.Encoding]::UTF8 }', 'starfield-four-card-process-encoding-restoration'],
  [splashPath, "if ($Provider -eq 'starfield2vr') { return $false }", "if ($Provider -eq 'starfield2vr') { return $true }", 'starfield-four-card-fourth-card-native-hold'],
  [splashPath, "if ($receipt.PSObject.Properties[$name].Value -isnot [bool]) { throw ('monitor-custody-boolean-invalid:' + $name) }", '# if ($receipt.PSObject.Properties[$name].Value -isnot [bool]) { throw (\'monitor-custody-boolean-invalid:\' + $name) }', 'starfield-four-card-custody-boolean-types'],
  [splashPath, "[Parameter(Mandatory)][ValidateSet('status', 'check', 'automatic', 'rollback', 'pin', 'unpin', 'experimental-on', 'experimental-off')][string]$Action,", '[Parameter(Mandatory)][string]$Action,', 'starfield-four-card-updates-action-estate'],
  [splashPath, "$arguments = @($updatesScript, '--action', $Action)", "$arguments = @($updatesScript, '--action', $Action, '--path', $env:EVIL)", 'starfield-four-card-updates-fixed-arguments'],
  [splashPath, '$updatesState.Pipe.CloseInput()', '$updatesState.Pipe.CloseInput()\n        $process.WaitForExit()', 'starfield-four-card-updates-never-block-play'],
  [splashPath, '$updatesPollTimer.Start()', '# $updatesPollTimer.Start()', 'starfield-four-card-updates-asynchronous-poll'],
  [splashPath, '$result.ok -isnot [bool] -or', '$result.ok -isnot [string] -or', 'starfield-four-card-updates-result-types'],
  [splashPath, "if ($processState.CloseRequested -or $processState.ProviderBusy -or $monitorState.Process -or -not $monitorState.ProviderSlotReleased -or -not $monitorState.DurableCustodyReleased) { return }", "if ($processState.CloseRequested -or $updatesState.Process) { return }", 'starfield-four-card-updates-never-block-play'],
  [splashPath, 'if (-not (Test-MonitorProviderCustody)) {', 'if ($false) {', 'starfield-four-card-slot-admission-before-start'],
  [splashPath, 'foreach ($child in @($Children.ToArray())) {', "foreach ($child in @(Get-Process -Name 'Starfield')) {", 'starfield-four-card-owner-child-only-cleanup'],
  [launcherPath, "'starfield2vr' { 'LAUNCH_STARFIELD2VR' }", "'starfield2vr' { 'LAUNCH_MUTAR_OPENXR' }", 'starfield-launcher-provider-action-map-invalid'],
  [launcherPath, 'if ($decision.ok -and [string]$decision.action -ne $expectedAction) {', 'if ($false) {', 'starfield-launcher-provider-action-gate-missing'],
  [launcherPath, "if ($selectedProvider -notin @('mutar-openxr', 'vorpx', 'starfield2vr')) {", "# if ($selectedProvider -notin @('mutar-openxr', 'vorpx', 'starfield2vr')) {", 'starfield-launcher-provider-allowlist-not-executable'],
  [launchPolicyPath, 'return Object.freeze({ ok: false, blocker: STARFIELD2VR_NATIVE_QUALIFICATION_BLOCKER, ownerGoal: 1904 });', 'return Object.freeze({ ok: true, blocker: \'\', ownerGoal: 1904 });', 'starfield-four-card-native-qualification-unavailable'],
  [launchPolicyPath, "addBlocker(blockers, nativeQualification.ok !== true, nativeQualification.blocker);", '// addBlocker(blockers, nativeQualification.ok !== true, nativeQualification.blocker);', 'starfield-four-card-launch-native-qualification-enforced'],
  [launchPolicyPath, "proof.checks?.[check] !== true", "proof.checks?.[check] !== 'true'", 'starfield-four-card-qualification-scalar-checks'],
  [slotPath, "'injection-proxy': 'dxgi.dll',", "'injection-proxy': 'Starfield.exe',", 'starfield-four-card-slot-injection-target'],
  [slotPath, "requireCondition(inside(providerRoot, sourcePath), 'provider-source-outside-cache:' + role);", '// requireCondition(inside(providerRoot, sourcePath), \'provider-source-outside-cache:\' + role);', 'starfield-four-card-slot-cache-containment'],
  [slotPath, "const identity = 'Stephanos.StarfieldVrSlot-' + digest(normalized(await realpath(gameRoot))).slice(0, 40);", "const identity = 'Stephanos.StarfieldVrSlot-' + digest(manifestPath).slice(0, 40);", 'starfield-four-card-slot-game-root-mutex'],
  [slotPath, "requireCondition(observed.raw === current.raw, 'provider-slot-receipt-concurrent-change');", '// requireCondition(observed.raw === current.raw, \'provider-slot-receipt-concurrent-change\');', 'starfield-four-card-slot-receipt-cas'],
  [slotPath, 'try { await copyFile(source, destination, constants.COPYFILE_EXCL); }', 'try { await copyFile(source, destination); }', 'starfield-four-card-slot-preserve-exclusive'],
  [slotPath, "requireCondition(options.apply === true, 'provider-slot-rollback-apply-required');", '// requireCondition(options.apply === true, \'provider-slot-rollback-apply-required\');', 'starfield-four-card-slot-rollback-apply-gate'],
  [slotPath, 'nativeQualificationProven: false, packagePointerRestored: false, launchAllowed: false }, current);', 'nativeQualificationProven: true, packagePointerRestored: true, launchAllowed: true }, current);', 'starfield-four-card-slot-restoration-limited-truth'],
  [slotPath, "return info.dev + ':' + info.ino + ':' + canonical;", 'return canonical;', 'starfield-four-card-slot-captured-directory-identity'],
  [slotPath, 'await checkpoint(phase);\n  await assertCurrentOwned(plan, current);', 'await checkpoint(phase);\n  // await assertCurrentOwned(plan, current);', 'starfield-four-card-slot-publish-rechecks-before-no-clobber'],
  [slotPath, 'try { await link(source, target); }', 'try { await rename(source, target); }', 'starfield-four-card-slot-overwriting-live-rename'],
  [slotPath, 'async function assertCurrentOwned(plan, current) {\n  await assertGameRootOwned(plan);', 'async function assertCurrentOwned(plan, current) {\n  // await assertGameRootOwned(plan);', 'starfield-four-card-slot-effect-ownership'],
  [slotPath, 'await beforeEffect();\n  await assertNoLinks(filePath);\n  await rm(filePath);', 'await beforeEffect();\n  // await assertNoLinks(filePath);\n  await rm(filePath);', 'starfield-four-card-slot-cleanup-owned-effect'],
  [updatesAdapterPath, "ensure(['--action', '--provider'].includes(key), 'update-argument-not-allowlisted');", "ensure(['--action', '--provider', '--path'].includes(key), 'update-argument-not-allowlisted');", 'starfield-four-card-updates-cli-input-estate'],
  [updatesAdapterPath, "&& !parsed.port && ['release-assets.githubusercontent.com', 'objects.githubusercontent.com'].includes(parsed.hostname);", "&& !parsed.port && ['release-assets.githubusercontent.com', 'evil.example'].includes(parsed.hostname);", 'starfield-four-card-updates-asset-redirect-estate'],
  [updatesAdapterPath, "ensure(sha256(bytes) === candidate.asset.sha256, 'release-asset-hash-mismatch');", '// ensure(sha256(bytes) === candidate.asset.sha256, \'release-asset-hash-mismatch\');', 'starfield-four-card-updates-asset-digest'],
  [updatesAdapterPath, "const destination = path.join(vrRoot, 'providers', candidate.provider, 'updates', candidate.asset.sha256);", 'const destination = manifest.gameRoot;', 'starfield-four-card-updates-cache-only-stage'],
  [updatesAdapterPath, "candidate.status = 'STAGED_AWAITING_QUALIFICATION';", "candidate.status = 'READY';", 'starfield-four-card-updates-candidate-not-active'],
  [updatesAdapterPath, '&& receipt.signalActive === false && receipt.preparePending === false', "&& receipt.signalActive === 'false' && receipt.preparePending === 'false'", 'starfield-four-card-updates-admission-strict-booleans'],
  [updatesAdapterPath, 'state.check.outcome = state.status;', '// state.check.outcome = state.status;', 'starfield-four-card-updates-attempt-terminalization'],
  [updatesPolicyPath, "repository: 'Kingmemarley/Starfield2VR'", "repository: 'other/Starfield2VR'", 'starfield-four-card-updates-fourth-upstream'],
  [updatesPolicyPath, 'canRollback: false,', 'canRollback: true,', 'starfield-four-card-updates-rollback-projection-hold'],
  [updatesPolicyPath, '&& (experimentalOptIn || release.prerelease === false)', '&& true', 'starfield-four-card-updates-experimental-opt-in'],
  [nativeTestPath, "$env:RUNNER_ENVIRONMENT -ceq 'github-hosted'", '$true', 'starfield-four-card-ui-smoke-hosted-only'],
  [nativeTestPath, '$updatesButton.PerformClick()', '$updatesButton.PerformClick()\n                $hybridButton.PerformClick()', 'starfield-four-card-ui-smoke-no-provider-dispatch'],
  [nativeTestPath, 'Assert-True ($activeAfterExit -eq 0)', 'Assert-True $true', 'starfield-four-card-ui-smoke-zero-descendants'],
  [nativeTestPath, 'nativeDeviceCommissioned = $false; providerQualificationProven = $false', 'nativeDeviceCommissioned = $true; providerQualificationProven = $true', 'starfield-four-card-ui-smoke-limited-truth'],
  [shortcutPath, "if ($PSCmdlet.ShouldProcess($shortcutPath, 'Create or update Starfield VR desktop shortcut')) {", 'if ($true) {', 'starfield-four-card-shortcut-mutation-gate'],
  [shortcutPath, "    'shared/agents/starfieldVrUpdatesV1.mjs'", "    'shared/agents/starfieldVrUpdatesV1.mjs.not-reviewed'", 'starfield-four-card-shortcut-dependency-estate'],
];
for (const [path, before, after, code] of hostileFourCardChanges) {
  test('four-card hostile full-source change: ' + code + ' (' + path.split('/').at(-1) + ')', () => {
    const result = assertFourCardRefused(fourCardMutatedSource(path, before, after), code);
    assert.ok(result.findings.some(row => row.code === 'starfield-four-card-source-not-independently-reviewed'));
  });
}

test('new full-source profile cannot broaden historical one-file launcher eligibility', () => {
  const result = analyzeWindowsAuthorityStarfieldVrLauncherReviewV1(input(fourCardFixtures.get(launcherPath)));
  assert.equal(result.clean, false);
  assert.equal(analyzeWindowsAuthorityStarfieldVrLauncherReviewV1(input()).clean, true);
});

const pairedFixture = JSON.parse(await readFile(new URL('./fixtures/starfield-paired-monitor-3607.json', import.meta.url), 'utf8'));
function pairedInput() {
  const candidate = fourCardInput();
  candidate.prNumber = 3607;
  candidate.branch = 'codex/starfield-virtual-game-test';
  candidate.analysis.findings = WINDOWS_AUTHORITY_STARFIELD_PAIRED_PATHS_V1.map(path => ({severity: 'P0', code: 'unsupported-high-risk-surface', path}));
  candidate.analysis.counts = {P0: 9, P1: 0, P2: 0};
  candidate.analysis.finalVerdict = 'INDEPENDENT_SECURITY_REVIEW_FINDINGS';
  candidate.sources = WINDOWS_AUTHORITY_STARFIELD_PAIRED_SOURCE_PATHS_V1.map(path => fourCardSource(path, pairedFixture[path]));
  return candidate;
}
function pairedRefused(candidate, code) {
  for (const analyze of [analyzeWindowsAuthorityStarfieldPairedReviewV1, analyzeWindowsAuthoritySpecialistReview]) {
    const result = analyze(candidate);
    assert.equal(result.clean, false);
    assert.deepEqual(result.proofRefs, []);
    if (code && analyze === analyzeWindowsAuthorityStarfieldPairedReviewV1)
      assert.ok(result.findings.some(row => row.code === 'starfield-paired-' + code), JSON.stringify(result.findings));
  }
}
test('paired monitor profile authenticates thirteen sources without granting game or merge authority', () => {
  for (const analyze of [analyzeWindowsAuthorityStarfieldPairedReviewV1, analyzeWindowsAuthoritySpecialistReview]) {
    const candidate = pairedInput(), result = analyze(candidate);
    assert.equal(result.eligible, true);
    assert.equal(result.clean, true, JSON.stringify(result.findings));
    assert.equal(result.proofRefs.length, 13);
    assert.deepEqual(result.reviewedPaths, WINDOWS_AUTHORITY_STARFIELD_PAIRED_SOURCE_PATHS_V1);
    for (const field of ['sourceMutationAllowed', 'mergeAuthority', 'runtimeMutationAllowed',
      'providerQualificationAuthority', 'qualifiedReviewerEnrollmentAuthority', 'nativeDeviceCommissioned',
      'playableVRProven', 'gameImageTransferProven', 'performanceMeasurementProven']) assert.equal(result[field], false, field);
    for (const row of candidate.sources) assert.equal(row.blobSha, WINDOWS_AUTHORITY_STARFIELD_PAIRED_BLOBS_V1[row.path]);
  }
});
test('paired monitor planning asks for all helpers but produces no positive proof', () => {
  const candidate = pairedInput(); candidate.sources = [];
  const result = analyzeWindowsAuthoritySpecialistReview(candidate);
  assert.equal(result.eligible, true); assert.equal(result.clean, false);
  assert.deepEqual(result.reviewedPaths, WINDOWS_AUTHORITY_STARFIELD_PAIRED_SOURCE_PATHS_V1);
  assert.deepEqual(result.proofRefs, []);
});
const pairedIdentityMutations = {
  repository: x => { x.repository = 'other/stephan-os'; },
  pr: x => { x.prNumber = 3550; },
  branch: x => { x.branch = 'codex/other'; },
  head: x => { x.sourceHead = 'A'.repeat(40); },
  sameBase: x => { x.baseSha = x.sourceHead; },
  baseMovedBefore: x => { x.lineageEvidence.liveMainBeforeSha = 'c'.repeat(40); },
  baseMovedAfter: x => { x.lineageEvidence.liveMainAfterSha = 'c'.repeat(40); },
  staleComparison: x => { x.lineageEvidence.comparison.behindBy = 1; },
  wrongMergeBase: x => { x.lineageEvidence.comparison.mergeBaseCommitSha = 'c'.repeat(40); },
  sourceCommitDrift: x => { x.lineageEvidence.sourceCommitSha = 'c'.repeat(40); },
  absentLineage: x => { delete x.lineageEvidence; },
  duplicateParent: x => { x.lineageEvidence.parents.push(x.lineageEvidence.parents[0]); },
  seriousFinding: x => { x.analysis.findings[0].code = 'arbitrary-command-execution'; },
  lowerSeverity: x => { x.analysis.findings[0].severity = 'P2'; },
  duplicateFinding: x => { x.analysis.findings[1] = {...x.analysis.findings[0]}; },
  missingFinding: x => { x.analysis.findings.pop(); },
  extraFinding: x => { x.analysis.findings.push({severity: 'P0', code: 'unsupported-high-risk-surface', path: 'other.py'}); },
  contradictoryCounts: x => { x.analysis.counts.P1 = 1; },
  stringCount: x => { x.analysis.counts.P0 = '9'; },
  falseClean: x => { x.analysis.clean = true; },
  falseVerdict: x => { x.analysis.finalVerdict = 'INDEPENDENT_SECURITY_REVIEW_CLEAN'; },
};
for (const [name, mutate] of Object.entries(pairedIdentityMutations)) test('paired monitor refuses ' + name, () => {
  const candidate = pairedInput(); mutate(candidate); pairedRefused(candidate);
});
for (const path of WINDOWS_AUTHORITY_STARFIELD_PAIRED_SOURCE_PATHS_V1) {
  test('paired monitor refuses changed or missing complete source: ' + path, () => {
    const changed = pairedInput();
    changed.sources = changed.sources.map(row => row.path === path ? fourCardSource(path, row.content + '\n# altered source\n') : row);
    pairedRefused(changed, 'source-not-independently-reviewed');
    const missing = pairedInput(); missing.sources = missing.sources.filter(row => row.path !== path);
    pairedRefused(missing, 'source-estate-invalid');
  });
}
for (const [name, mutate] of Object.entries({
  duplicate: x => x.sources.push({...x.sources[0]}),
  foreign: x => { x.sources[0].path = 'scripts/windows/other.py'; },
  ref: x => { x.sources[0].ref = 'c'.repeat(40); },
  hash: x => { x.sources[0].blobSha = 'c'.repeat(40); },
  length: x => { x.sources[0].size++; },
  schema: x => { x.sources[0].schemaVersion = 'caller-claims'; },
  content: x => { x.sources.at(-1).content = {}; },
})) test('paired monitor refuses malformed source ' + name, () => { const x = pairedInput(); mutate(x); pairedRefused(x); });
test('paired monitor refuses executable evidence without invoking any accessor or Proxy trap', () => {
  let hits = 0;
  const getter = pairedInput(); Object.defineProperty(getter.sources[0], 'content', {get() { hits++; throw Error('must not execute'); }});
  pairedRefused(getter);
  const proxy = pairedInput(); proxy.sources[0] = new Proxy({}, {ownKeys() {hits++; throw Error('must not execute'); }});
  pairedRefused(proxy);
  const cyclic = pairedInput(); cyclic.sources[0].cycle = cyclic; pairedRefused(cyclic);
  assert.equal(hits, 0);
});
for (const [suffix, before, after, code] of [
  ['monitor_session_custody.py', 'MAX_REPEAT_ATTEMPTS = 32', 'MAX_REPEAT_ATTEMPTS = 32000', 'attempt-bound'],
  ['paired_session_adapter.py', 'self.lock = core.RUN_DIRECTORY / "operator.lock"', 'self.lock = self.directory / "operator.lock"', 'common-lock'],
  ['paired_session_adapter.py', 'raise core.Blocked("Completed attempt records are immutable.")', 'pass', 'immutable-terminal'],
  ['paired_session_adapter.py', 'record.get("runtimeAdmissionGranted") is not False', 'record.get("runtimeAdmissionGranted") is not True', 'runtime-admission-separate'],
  ['splash_monitor_bridge.py', 'raise ProtocolError("The save confirmation is stale or belongs to another game.")', 'pass', 'fresh-save-confirmation'],
]) test('paired source pin and concrete invariant reject ' + code, () => {
  const candidate = pairedInput(); const row = candidate.sources.find(row => row.path.endsWith('/' + suffix));
  assert.ok(row.content.includes(before));
  Object.assign(row, fourCardSource(row.path, row.content.replace(before, after)));
  pairedRefused(candidate, code);
});

const prelaunchFixture = JSON.parse(await readFile(new URL('./fixtures/starfield-prelaunch-monitor-3612.json', import.meta.url), 'utf8'));
test('paired profile selection refuses non-record roots without throwing or producing proof', () => {
  for (const candidate of [null, undefined, false, true, 0, 1, NaN, '', '3612', 1n, Symbol('input'),
    [], [3612], () => {}, new Map(), new Set(), {}, Object.create(null)]) {
    for (const analyze of [analyzeWindowsAuthorityStarfieldPairedReviewV1, analyzeWindowsAuthoritySpecialistReview]) {
      let result;
      assert.doesNotThrow(() => { result = analyze(candidate); });
      assert.equal(result.eligible, false);
      assert.equal(result.clean, false);
      assert.deepEqual(result.proofRefs, []);
    }
  }
});
function prelaunchInput() {
  const candidate = pairedInput();
  candidate.prNumber = 3612;
  candidate.branch = 'codex/starfield-prelaunch-custody-fix';
  candidate.analysis.findings = WINDOWS_AUTHORITY_STARFIELD_PRELAUNCH_PATHS_V1.map(path => ({severity: 'P0', code: 'unsupported-high-risk-surface', path}));
  candidate.analysis.counts = {P0: 12, P1: 0, P2: 0};
  candidate.sources = WINDOWS_AUTHORITY_STARFIELD_PRELAUNCH_SOURCE_PATHS_V1.map(path => fourCardSource(path, prelaunchFixture[path]));
  return candidate;
}

test('prelaunch profile authenticates all eighteen reviewed sources without runtime or recovery authority', () => {
  for (const analyze of [analyzeWindowsAuthorityStarfieldPairedReviewV1, analyzeWindowsAuthoritySpecialistReview]) {
    const candidate = prelaunchInput(), result = analyze(candidate);
    assert.equal(result.eligible, true);
    assert.equal(result.clean, true, JSON.stringify(result.findings));
    assert.deepEqual(result.reviewedPaths, WINDOWS_AUTHORITY_STARFIELD_PRELAUNCH_SOURCE_PATHS_V1);
    assert.equal(result.proofRefs.length, 18);
    for (const row of candidate.sources) assert.equal(row.blobSha, WINDOWS_AUTHORITY_STARFIELD_PRELAUNCH_BLOBS_V1[row.path]);
    for (const field of ['sourceMutationAllowed', 'mergeAuthority', 'runtimeMutationAllowed',
      'providerQualificationAuthority', 'qualifiedReviewerEnrollmentAuthority', 'nativeDeviceCommissioned',
      'playableVRProven', 'gameImageTransferProven', 'performanceMeasurementProven']) assert.equal(result[field], false, field);
  }
});

test('prelaunch planning returns full source estate without positive evidence', () => {
  const candidate = prelaunchInput(); candidate.sources = [];
  const result = analyzeWindowsAuthoritySpecialistReview(candidate);
  assert.equal(result.eligible, true);
  assert.equal(result.clean, false);
  assert.deepEqual(result.reviewedPaths, WINDOWS_AUTHORITY_STARFIELD_PRELAUNCH_SOURCE_PATHS_V1);
  assert.deepEqual(result.proofRefs, []);
});

for (const [name, mutate] of Object.entries(pairedIdentityMutations)) test('prelaunch profile refuses ' + name, () => {
  const candidate = prelaunchInput(); mutate(candidate); pairedRefused(candidate);
});

for (const path of WINDOWS_AUTHORITY_STARFIELD_PRELAUNCH_SOURCE_PATHS_V1) {
  test('prelaunch refuses altered or missing reviewed bytes: ' + path, () => {
    const changed = prelaunchInput();
    changed.sources = changed.sources.map(row => row.path === path ? fourCardSource(path, row.content + '\n# altered source\n') : row);
    pairedRefused(changed, 'source-not-independently-reviewed');
    const missing = prelaunchInput(); missing.sources = missing.sources.filter(row => row.path !== path);
    pairedRefused(missing, 'source-estate-invalid');
  });
}

test('the two profiles cannot substitute source bytes, branch, findings or authority', () => {
  for (const field of ['sources', 'branch', 'analysis']) {
    const candidate = prelaunchInput(); candidate[field] = pairedInput()[field]; pairedRefused(candidate);
    const previous = pairedInput(); previous[field] = prelaunchInput()[field]; pairedRefused(previous);
  }
  const selfChange = prelaunchInput();
  selfChange.analysis.findings[0].code = 'approval-boundary-v2-self-change-requires-qualified-review';
  pairedRefused(selfChange);
});

test('prelaunch rejects executable or malformed evidence without invoking it', () => {
  let hits = 0;
  const getter = prelaunchInput();
  Object.defineProperty(getter, 'prNumber', {get() {hits++; throw Error('selector getter');}});
  pairedRefused(getter);
  const proxy = prelaunchInput();
  proxy.sources[0] = new Proxy({}, {ownKeys() {hits++; throw Error('source proxy');}});
  pairedRefused(proxy);
  const cyclic = prelaunchInput(); cyclic.sources[0].cycle = cyclic; pairedRefused(cyclic);
  assert.equal(hits, 0);
  for (const mutate of [
    c => c.sources.push({...c.sources[0]}),
    c => {c.sources[0].ref = 'c'.repeat(40);},
    c => {c.sources[0].blobSha = 'c'.repeat(40);},
    c => {c.sources[0].size++;},
    c => {c.sources[0].schemaVersion = 'caller-claim';},
    c => {c.sources[0].repository = 'other/repo';},
    c => {c.sources[0].content = {};},
  ]) {const candidate = prelaunchInput(); mutate(candidate); pairedRefused(candidate);}
});

const supportFixture = JSON.parse(await readFile(new URL('./fixtures/starfield-recovery-support-3616.json', import.meta.url), 'utf8'));
function supportInput() {
  const candidate = prelaunchInput();
  candidate.prNumber = 3616;
  candidate.branch = 'codex/starfield-prelaunch-recovery-support-v1';
  candidate.analysis.findings = WINDOWS_AUTHORITY_STARFIELD_RECOVERY_SUPPORT_PATHS_V1.map(path =>
    ({severity: 'P0', code: 'unsupported-high-risk-surface', path}));
  candidate.analysis.counts = {P0: 21, P1: 0, P2: 0};
  candidate.sources = WINDOWS_AUTHORITY_STARFIELD_RECOVERY_SUPPORT_SOURCE_PATHS_V1.map(path => fourCardSource(path, supportFixture[path]));
  return candidate;
}

test('support profile binds all twenty-one additions and eighteen unchanged reviewed dependencies', () => {
  assert.equal(WINDOWS_AUTHORITY_STARFIELD_RECOVERY_SUPPORT_PATHS_V1.length, 21);
  assert.equal(WINDOWS_AUTHORITY_STARFIELD_RECOVERY_SUPPORT_SOURCE_PATHS_V1.length, 39);
  for (const analyze of [analyzeWindowsAuthorityStarfieldPairedReviewV1, analyzeWindowsAuthoritySpecialistReview]) {
    const candidate = supportInput(), result = analyze(candidate);
    assert.equal(result.eligible, true);
    assert.equal(result.clean, true, JSON.stringify(result.findings));
    assert.deepEqual(result.reviewedPaths, WINDOWS_AUTHORITY_STARFIELD_RECOVERY_SUPPORT_SOURCE_PATHS_V1);
    assert.equal(result.proofRefs.length, 39);
    for (const row of candidate.sources)
      assert.equal(row.blobSha, WINDOWS_AUTHORITY_STARFIELD_RECOVERY_SUPPORT_BLOBS_V1[row.path]);
    for (const field of ['sourceMutationAllowed', 'mergeAuthority', 'runtimeMutationAllowed',
      'providerQualificationAuthority', 'qualifiedReviewerEnrollmentAuthority', 'nativeDeviceCommissioned',
      'playableVRProven', 'gameImageTransferProven', 'performanceMeasurementProven',
      'prelaunchRecoveryAdmissionGranted', 'issuerEnrollmentGranted', 'exceptionalRetirementQualified'])
      assert.equal(result[field], false, field);
  }
});

test('support planning asks for the entire source closure without manufacturing review proof', () => {
  const candidate = supportInput(); candidate.sources = [];
  const result = analyzeWindowsAuthoritySpecialistReview(candidate);
  assert.equal(result.eligible, true);
  assert.equal(result.clean, false);
  assert.deepEqual(result.reviewedPaths, WINDOWS_AUTHORITY_STARFIELD_RECOVERY_SUPPORT_SOURCE_PATHS_V1);
  assert.deepEqual(result.proofRefs, []);
});

for (const [name, mutate] of Object.entries(pairedIdentityMutations)) test('support profile refuses ' + name, () => {
  const candidate = supportInput(); mutate(candidate); pairedRefused(candidate);
});

for (const path of WINDOWS_AUTHORITY_STARFIELD_RECOVERY_SUPPORT_SOURCE_PATHS_V1) {
  test('support refuses changed or missing source including dependencies: ' + path, () => {
    const changed = supportInput();
    changed.sources = changed.sources.map(row => row.path === path ? fourCardSource(path, row.content + '\n# unreviewed\n') : row);
    pairedRefused(changed, 'source-not-independently-reviewed');
    const missing = supportInput(); missing.sources = missing.sources.filter(row => row.path !== path);
    pairedRefused(missing, 'source-estate-invalid');
  });
}

test('support cannot substitute previous profiles or approve its own specialist implementation', () => {
  for (const makePrevious of [prelaunchInput, pairedInput]) {
    for (const field of ['sources', 'branch', 'analysis']) {
      const candidate = supportInput(); candidate[field] = makePrevious()[field]; pairedRefused(candidate);
      const previous = makePrevious(); previous[field] = supportInput()[field]; pairedRefused(previous);
    }
  }
  const selfChange = supportInput();
  selfChange.analysis.findings[0].code = 'approval-boundary-v2-self-change-requires-qualified-review';
  pairedRefused(selfChange);
  const extra = supportInput();
  extra.analysis.findings.push({severity: 'P0', code: 'unsupported-high-risk-surface',
    path: 'shared/agents/windowsAuthorityStarfieldVrLauncherReviewV1.mjs'});
  extra.analysis.counts.P0++;
  pairedRefused(extra);
});

test('support refuses hostile, malformed and replayed source evidence without executing it', () => {
  let hits = 0;
  const getter = supportInput();
  Object.defineProperty(getter, 'prNumber', {get() {hits++; throw Error('selector getter');}});
  pairedRefused(getter);
  const proxy = supportInput();
  proxy.sources[0] = new Proxy({}, {ownKeys() {hits++; throw Error('source proxy');}});
  pairedRefused(proxy);
  const cyclic = supportInput(); cyclic.sources[0].cycle = cyclic; pairedRefused(cyclic);
  assert.equal(hits, 0);
  for (const mutate of [
    c => c.sources.push({...c.sources[0]}),
    c => {c.sources[0].ref = 'c'.repeat(40);},
    c => {c.sources[0].blobSha = 'c'.repeat(40);},
    c => {c.sources[0].size++;},
    c => {c.sources[0].schemaVersion = 'caller-claim';},
    c => {c.sources[0].repository = 'other/repo';},
    c => {c.sources[0].content = {};},
  ]) {const candidate = supportInput(); mutate(candidate); pairedRefused(candidate);}
});
