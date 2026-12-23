import { createHash } from 'node:crypto';
import { types } from 'node:util';

export const WINDOWS_AUTHORITY_STARFIELD_VR_LAUNCHER_PATHS_V1 = Object.freeze([
  'scripts/windows/launch-starfield-vr.ps1',
]);

const SOURCE_SCHEMA = 'stephanos.windows-authority-source.v1';
const EXACT_HEAD = /^[a-f0-9]{40}$/;
const GIT_BLOB = /^[a-f0-9]{40}$/;
const MAX_BYTES = 256 * 1024;

function text(value) { return String(value ?? '').trim(); }
function finding(code, summary, path) {
  return Object.freeze({ severity: 'P0', code, summary, path });
}
function gitBlobSha(content) {
  const bytes = Buffer.from(content, 'utf8');
  return createHash('sha1').update('blob ' + bytes.length + '\0', 'utf8').update(bytes).digest('hex');
}
function exactSource(source, repository, head, path) {
  const content = typeof source?.content === 'string' ? source.content : '';
  const size = Buffer.byteLength(content, 'utf8');
  return Boolean(
    source && typeof source === 'object' && !Array.isArray(source) &&
    source.schemaVersion === SOURCE_SCHEMA &&
    source.repository === repository &&
    source.path === path &&
    source.ref === head &&
    source.exists === true &&
    Number.isSafeInteger(source.size) &&
    source.size === size &&
    size > 0 && size <= MAX_BYTES &&
    GIT_BLOB.test(text(source.blobSha)) &&
    source.blobSha === gitBlobSha(content)
  );
}
function escalationPaths(analysis = {}) {
  const findings = Array.isArray(analysis?.findings) ? analysis.findings : [];
  if (findings.length !== 1) return [];
  const item = findings[0];
  const path = text(item?.path);
  return text(item?.severity).toUpperCase() === 'P0' &&
    text(item?.code) === 'unsupported-high-risk-surface' &&
    path === WINDOWS_AUTHORITY_STARFIELD_VR_LAUNCHER_PATHS_V1[0]
      ? [path]
      : [];
}
function requireLiteral(findings, source, literal, code, summary, path) {
  if (!source.includes(literal)) findings.push(finding(code, summary, path));
}
function forbid(findings, source, pattern, code, summary, path) {
  if (pattern.test(source)) findings.push(finding(code, summary, path));
}
function extractPowerShellFunction(source, signature) {
  const lines = String(source ?? '').split(/\r?\n/);
  const starts = lines.map((line, index) => line.trim() === signature ? index : -1).filter((index) => index >= 0);
  if (starts.length !== 1) return '';
  let depth = 0;
  let entered = false;
  const body = [];
  for (let index = starts[0]; index < lines.length; index += 1) {
    const line = lines[index];
    body.push(line);
    const structural = line.replace(/#.*$/, '');
    for (const char of structural) {
      if (char === '{') {
        depth += 1;
        entered = true;
      } else if (char === '}') {
        depth -= 1;
      }
    }
    if (entered && depth === 0) return body.join('\n');
    if (depth < 0) return '';
  }
  return '';
}
function metaAirLinkIsolationHelperClean(source, {
  signature,
  exactStartProcess,
}) {
  const helper = extractPowerShellFunction(source, signature);
  if (!helper) return false;
  // Exact current-main child-only telemetry contract. This is deliberately a
  // byte-closed alternative, not a general permission for environment changes.
  // Any helper edit requires a new independently reviewed contract digest.
  const environmentSets = value => value.match(/\[Environment\]::SetEnvironmentVariable\(/g)?.length ?? 0;
  if (environmentSets(source) !== environmentSets(helper)) return false;
  if (createHash('sha256').update(helper).digest('hex') === 'c01ffa6d92b40028e6e2e5e948a13977be727231d2fbb9ae8900673182394576') return true;
  const executableLines = helper.split(/\r?\n/)
    .map((line) => line.replace(/#.*$/, '').trim())
    .filter(Boolean);
  const processStarts = executableLines.filter((line) => /\bStart-Process\b/i.test(line));
  const disableSet = /\[Environment\]::SetEnvironmentVariable\(\s*\$virtualDesktopOculusCompatibilityDisableEnvironment\s*,\s*'1'\s*,\s*'Process'\s*\)/m.test(helper);
  const restoreSet = /\[Environment\]::SetEnvironmentVariable\(\s*\$virtualDesktopOculusCompatibilityDisableEnvironment\s*,\s*\$previous\s*,\s*'Process'\s*\)/m.test(helper);
  const previousRead = /\$previous\s*=\s*\[Environment\]::GetEnvironmentVariable\(\s*\$virtualDesktopOculusCompatibilityDisableEnvironment\s*,\s*'Process'\s*\)/m.test(helper);
  return disableSet
    && restoreSet
    && previousRead
    && processStarts.length === 1
    && processStarts[0] === exactStartProcess;
}
function parsePowerShellExecutableLines(source) {
  const rows = [];
  let blockComment = false;
  let hereQuote = '';
  let depth = 0;
  const blockStack = [];

  for (const rawLine of String(source ?? '').split(/\r?\n/)) {
    if (hereQuote) {
      if (rawLine.trim() === hereQuote + '@') hereQuote = '';
      continue;
    }

    let code = '';
    let structural = '';
    let single = false;
    let double = false;

    for (let index = 0; index < rawLine.length; index += 1) {
      const char = rawLine[index];
      const next = rawLine[index + 1] ?? '';

      if (blockComment) {
        if (char === '#' && next === '>') {
          blockComment = false;
          index += 1;
        }
        continue;
      }
      if (!single && !double && char === '<' && next === '#') {
        blockComment = true;
        index += 1;
        continue;
      }
      if (!single && !double && char === '#') break;

      if (single) {
        code += char;
        structural += ' ';
        if (char === "'" && next === "'") {
          code += next;
          structural += ' ';
          index += 1;
        } else if (char === "'") {
          single = false;
        }
        continue;
      }

      if (double) {
        code += char;
        structural += ' ';
        if (char === '`' && next) {
          code += next;
          structural += ' ';
          index += 1;
        } else if (char === '"') {
          double = false;
        }
        continue;
      }

      if (char === "'") {
        single = true;
        code += char;
        structural += ' ';
        continue;
      }
      if (char === '"') {
        double = true;
        code += char;
        structural += ' ';
        continue;
      }

      code += char;
      structural += char;
    }

    const trimmed = code.trim();
    const structuralTrimmed = structural.trim();
    const depthBefore = depth;
    const enclosingBlocks = Object.freeze([...blockStack]);
    if (trimmed) rows.push(Object.freeze({ code: trimmed, structural: structuralTrimmed, depthBefore, enclosingBlocks }));

    const hereStart = trimmed.match(/@(["'])\s*$/);
    if (hereStart) hereQuote = hereStart[1];

    for (const char of structural) {
      if (char === '}') {
        depth = Math.max(0, depth - 1);
        if (blockStack.length > 0) blockStack.pop();
      }
      if (char === '{') {
        depth += 1;
        blockStack.push(trimmed);
      }
    }
  }

  return rows;
}
function requireExecutableStatement(findings, rows, statement, depth, code, summary, path) {
  if (!rows.some((row) => row.code === statement && row.depthBefore === depth)) {
    findings.push(finding(code, summary, path));
  }
}
function requireExecutableStatementWithin(findings, rows, statement, depth, enclosingBlocks, code, summary, path) {
  const expected = Array.isArray(enclosingBlocks) ? enclosingBlocks : [];
  const clean = rows.some((row) => {
    if (row.code !== statement || row.depthBefore !== depth) return false;
    const actual = Array.isArray(row.enclosingBlocks) ? row.enclosingBlocks : [];
    if (actual.length < expected.length) return false;
    return expected.every((block, index) => actual[actual.length - expected.length + index] === block);
  });
  if (!clean) findings.push(finding(code, summary, path));
}
function requireUniqueExecutableAssignment(findings, rows, variableName, expectedStatement, code, summary, path) {
  const assignmentPattern = new RegExp('^\\$' + variableName + '\\s*(?:=|\\+=|-=|\\*=|/=|%=)', 'i');
  const setVariablePattern = new RegExp('^Set-Variable\\b.*(?:-Name\\s+[\"\\\']?' + variableName + '[\"\\\']?|[\"\\\']?' + variableName + '[\"\\\']?)', 'i');
  const assignments = rows.filter((row) => assignmentPattern.test(row.code) || setVariablePattern.test(row.code));
  if (assignments.length !== 1 || assignments[0].code !== expectedStatement) {
    findings.push(finding(code, summary, path));
  }
}
function requireExactExecutableSequence(findings, rows, sequence, depth, code, summary, path) {
  let matches = 0;
  for (let index = 0; index <= rows.length - sequence.length; index += 1) {
    const clean = sequence.every((statement, offset) => (
      rows[index + offset].code === statement && rows[index + offset].depthBefore === depth
    ));
    if (clean) matches += 1;
  }
  if (matches !== 1) findings.push(finding(code, summary, path));
}
function requireClosedProcessEstate(findings, rows, path, source) {
  const commonStarts = new Map([
    ['Start-Process -FilePath $metaClientPath | Out-Null', 1],
    ['$companionProcess = Start-Process -FilePath $companionExecutable -PassThru', 1],
  ]);
  const legacyGameStart = '$gameProcess = Start-Process -FilePath $launchExecutable -WorkingDirectory $workingDirectory -PassThru';
  const isolatedGameStart = 'return Start-Process -FilePath $ExecutablePath -WorkingDirectory $WorkingDirectory -PassThru';
  const starts = rows.filter((row) => /\bStart-Process\b/i.test(row.structural));
  const commonClean = [...commonStarts.entries()].every(([code, depth]) =>
    starts.some((row) => row.code === code && row.depthBefore === depth));
  const legacyShape = starts.length === 3
    && commonClean
    && starts.some((row) => row.code === legacyGameStart && row.depthBefore === 1);
  const isolationUses = rows.filter((row) => /\bStart-StarfieldWithMetaAirLinkIsolation\b/i.test(row.structural));
  const isolatedShape = starts.length === 3
    && commonClean
    && starts.some((row) => row.code === isolatedGameStart && row.depthBefore === 2)
    && isolationUses.length === 2
    && isolationUses.some((row) => row.code === 'function Start-StarfieldWithMetaAirLinkIsolation {' && row.depthBefore === 0)
    && isolationUses.some((row) => ["$gameProcess = Start-StarfieldWithMetaAirLinkIsolation -ExecutablePath $launchExecutable -WorkingDirectory $workingDirectory", "$gameProcess = Start-StarfieldWithMetaAirLinkIsolation -ExecutablePath $launchExecutable -WorkingDirectory $workingDirectory -VisualTelemetry $(if ($performanceMode) { $performanceMode.visualTelemetry } else { $null })"].includes(row.code) && row.depthBefore === 1)
    && source.includes("$virtualDesktopOculusCompatibilityDisableEnvironment = 'DISABLE_XR_APILAYER_VIRTUALDESKTOP_OCULUS_COMPATIBILITY'")
    && metaAirLinkIsolationHelperClean(source, {
      signature: 'function Start-StarfieldWithMetaAirLinkIsolation {',
      exactStartProcess: isolatedGameStart,
    });
  const startsClean = legacyShape || isolatedShape;
  if (!startsClean) {
    findings.push(finding(
      'starfield-launcher-process-estate-not-closed',
      'Launcher process starts must remain exactly the reviewed Meta client, vorpX companion and verified game executable boundaries; telemetry guardian creation stays inside the fixed performance helper.',
      path,
    ));
  }

  const expectedCalls = [
    ['$decisionJson = & $NodeExecutablePath $decisionScript --profile $ProfilePath --observations $observationsPath 2>&1 | Out-String', 1],
    ["$resourceGuardJson = & $powershellExecutable -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $gamingResourceGovernorScript -Action PrepareGaming -ProcessName 'Starfield' -ProfileName 'vr-maximum' 2>&1 | Out-String", 1],
    ['$performanceJson = & $powershellExecutable -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $performanceModeScript -Action Enter -WorkspaceRoot $workspaceRoot -GameRoot $workingDirectory -Provider $selectedProvider -ProfilePath ([string]$profileObservation.path) -ProfileSha256 ([string]$profileObservation.sha256) -LaunchSessionId $launchSessionId -SourceHead $sourceHead 2>&1 | Out-String', 2],
    ['& $powershellExecutable -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $performanceModeScript -Action Restore -SessionPath ([string]$performanceMode.sessionPath) | Out-Null', 2],
    ['$guardianJson = & $powershellExecutable -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $performanceModeScript -Action StartGuard -SessionPath ([string]$performanceMode.sessionPath) -GameProcessId ([int]$gameProcess.Id) 2>&1 | Out-String', 2],
    ['& $powershellExecutable -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $performanceModeScript -Action Restore -SessionPath ([string]$performanceMode.sessionPath) | Out-Null', 3],
  ];
  // Admit only the complete fixed application lookup/read-head block. Merely
  // matching the call line would permit an arbitrary executable rebinding.
  const sourceHeadBlock = extractPowerShellFunction(source, "$sourceHead = if ([string]$env:STEPHANOS_SOURCE_HEAD -match '^[a-fA-F0-9]{40}$') {");
  if (createHash('sha256').update(sourceHeadBlock).digest('hex') === 'ece043bf80990b5c7d03c76dfbefb1b93b7621cd4b77df504d27a624e3cff2d7') {
    requireUniqueExecutableAssignment(findings, rows, 'sourceHead', "$sourceHead = if ([string]$env:STEPHANOS_SOURCE_HEAD -match '^[a-fA-F0-9]{40}$') {",
      'starfield-launcher-source-head-binding-not-immutable', 'The read-head decision must remain one executable assignment.', path);
    requireExecutableStatement(findings, rows, "$sourceHead = if ([string]$env:STEPHANOS_SOURCE_HEAD -match '^[a-fA-F0-9]{40}$') {", 0,
      'starfield-launcher-source-head-not-top-level', 'The fixed source-head observation must remain executable at the top level.', path);
    requireUniqueExecutableAssignment(findings, rows, 'gitCommand',
      "$gitCommand = Get-Command -Name 'git.exe' -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1",
      'starfield-launcher-git-observation-binding-not-immutable', 'The read-head Git application binding must remain unique and fixed.', path);
    expectedCalls.push(['$candidateHead = (& $gitCommand.Source -C $repositoryRoot rev-parse HEAD 2>$null | Select-Object -First 1).Trim().ToLowerInvariant()', 3]);
  }
  const calls = rows.filter((row) => /(^|[=;(]\s*)&\s+\$/i.test(row.structural));
  const actualEstate = calls.map((row) => `${row.depthBefore}:${row.code}`).sort();
  const expectedEstate = expectedCalls.map(([code, depth]) => `${depth}:${code}`).sort();
  const callsClean = actualEstate.length === expectedEstate.length
    && actualEstate.every((value, index) => value === expectedEstate[index]);
  if (!callsClean) {
    findings.push(finding(
      'starfield-launcher-call-operator-estate-not-closed',
      'PowerShell call-operator authority must remain exactly the canonical decision, gaming resource preflight, and bounded MutaR performance enter/restore commands.',
      path,
    ));
  }
}
function reviewLauncher(source, path, findings, fourCardProfile = false) {
  const required = [
    ["$decisionScript = Join-Path $repositoryRoot 'scripts\\starfield-vr-launch-decision.mjs'", 'starfield-launcher-decision-policy-missing', 'Launcher must delegate launch authority to the canonical decision policy.'],
    ["$performanceModeScript = Join-Path $repositoryRoot 'scripts\\windows\\starfield-vr-performance-mode.ps1'", 'starfield-launcher-performance-mode-path-missing', 'MutaR performance mode must remain bound to the repository-local reviewed helper.'],
    ["$gamingResourceGovernorScript = Join-Path $repositoryRoot 'scripts\\windows\\run-vr-resource-governor.ps1'", 'starfield-launcher-gaming-resource-governor-path-missing', 'Gaming resource preflight must remain bound to the repository-local reviewed governor.'],
    ["$resourceGuardJson = & $powershellExecutable -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $gamingResourceGovernorScript -Action PrepareGaming -ProcessName 'Starfield' -ProfileName 'vr-maximum' 2>&1 | Out-String", 'starfield-launcher-gaming-resource-preflight-missing', 'Starfield must enter the bounded gaming resource preflight before process launch.'],
    ["$powershellExecutable = Join-Path $PSHOME 'powershell.exe'", 'starfield-launcher-powershell-boundary-missing', 'MutaR helper execution must remain bound to the current canonical PowerShell host.'],
    ["'stephanos.starfield-vr-launch-profile.v1'", 'starfield-launcher-profile-schema-missing', 'Verified launch profile schema must remain explicit.'],
    ["'meta-air-link'", 'starfield-launcher-air-link-boundary-missing', 'Meta Air Link must remain the fixed transport boundary.'],
    [fourCardProfile ? "if ($selectedProvider -notin @('mutar-openxr', 'vorpx', 'starfield2vr')) {" : "@('mutar-openxr', 'vorpx')", 'starfield-launcher-provider-allowlist-missing', 'Provider selection must remain closed to the independently reviewed provider estate.'],
    ["Get-Process -Name 'OculusDash'", 'starfield-launcher-air-link-proof-missing', 'Air Link readiness must remain bound to OculusDash observation.'],
    ["'HKLM:\\SOFTWARE\\Khronos\\OpenXR\\1'", 'starfield-launcher-openxr-observation-missing', 'OpenXR runtime observation must remain bound to the Khronos registry location.'],
    ["Get-FileHash -LiteralPath $Path -Algorithm SHA256", 'starfield-launcher-file-hash-proof-missing', 'Observed launch files must remain SHA-256 bound.'],
    ["[System.IO.File]::WriteAllText(", 'starfield-launcher-observation-write-not-bounded', 'Decision observations must use the explicit byte-writing path.'],
    ["New-Object System.Text.UTF8Encoding($false)", 'starfield-launcher-observation-bom-guard-missing', 'Decision observations must remain UTF-8 without BOM for Node JSON parsing.'],
    ["& $NodeExecutablePath $decisionScript --profile $ProfilePath --observations $observationsPath", 'starfield-launcher-canonical-decision-invocation-missing', 'Launcher must invoke only the canonical decision script with bounded profile and observation inputs.'],
    ["if ($ReadinessOnly)", 'starfield-launcher-readiness-gate-missing', 'Readiness-only mode must remain first-class and fail closed before launch.'],
    ["if (-not $decision.ok)", 'starfield-launcher-decision-gate-missing', 'Game launch must remain gated on a successful canonical decision.'],
    ["if ($decision.action -eq 'LAUNCH_VORPX')", 'starfield-launcher-vorpx-action-gate-missing', 'vorpX companion launch must remain gated on the canonical vorpX action.'],
    ["$launchExecutable = (Resolve-Path -LiteralPath $gameLaunchPath).Path", 'starfield-launcher-verified-executable-resolution-missing', 'Launch executable must be resolved only from the verified profile path.'],
    ["$verifiedWorkingDirectory = [System.IO.Path]::GetDirectoryName($launchExecutable)", 'starfield-launcher-verified-working-directory-missing', 'Writable MutaR state must derive from the verified executable directory.'],
    ["game-installation-root-not-bound-to-launch-executable", 'starfield-launcher-installation-root-binding-missing', 'Declared installationRoot must fail closed when it differs from the verified executable directory.'],
    ["$workingDirectory = $verifiedWorkingDirectory", 'starfield-launcher-working-directory-binding-missing', 'Launch and MutaR mutation must use the verified executable directory.'],
    ["Nothing was changed and flat Starfield was not started.", 'starfield-launcher-flat-fallback-boundary-missing', 'Fail-closed flat-game boundary must remain explicit.'],
  ];
  for (const [literal, code, summary] of required) {
    requireLiteral(findings, source, literal, code, summary, path);
  }

  const executableRows = parsePowerShellExecutableLines(source);
  if (fourCardProfile) {
    const providerGate = "if ($selectedProvider -notin @('mutar-openxr', 'vorpx', 'starfield2vr')) {";
    requireExecutableStatement(findings, executableRows, providerGate, 0,
      'starfield-launcher-provider-allowlist-not-executable', 'The closed provider allowlist must execute at the top level.', path);
    requireExecutableStatementWithin(findings, executableRows, "$profileBlockers += 'provider-not-allowlisted'", 1, [providerGate],
      'starfield-launcher-provider-allowlist-not-enforced', 'An unknown provider must add the blocking decision input.', path);
    requireUniqueExecutableAssignment(findings, executableRows, 'expectedAction', '$expectedAction = switch ($selectedProvider) {',
      'starfield-launcher-provider-action-map-not-immutable', 'Canonical action identity must be mapped once from the selected provider.', path);
    for (const statement of ["'mutar-openxr' { 'LAUNCH_MUTAR_OPENXR' }", "'vorpx' { 'LAUNCH_VORPX' }", "'starfield2vr' { 'LAUNCH_STARFIELD2VR' }"]) {
      requireExecutableStatementWithin(findings, executableRows, statement, 1, ['$expectedAction = switch ($selectedProvider) {'],
        'starfield-launcher-provider-action-map-invalid', 'Every provider must retain its own exact canonical launch action.', path);
    }
    const actionGate = 'if ($decision.ok -and [string]$decision.action -ne $expectedAction) {';
    requireExecutableStatement(findings, executableRows, actionGate, 0,
      'starfield-launcher-provider-action-gate-missing', 'A successful decision for another provider must be blocked before readiness or launch.', path);
    requireExecutableStatementWithin(findings, executableRows, "Complete-BlockedLaunch -Blockers @('launch-decision-provider-action-mismatch')", 1, [actionGate],
      'starfield-launcher-provider-action-gate-not-enforced', 'Provider/action mismatch must terminate through the existing blocked-launch path.', path);
    for (const [signature, digest] of [
      ['function Get-StarfieldGameObservation {', 'd63d1e4adf6d9ceeab4cbc2c9d1209dc84bc3e2937e413c3a512bade86125611'],
      ['function Get-StarfieldDistributionObservation {', 'a661fe44f07c4a3961bddbed6457dcdaa3ea6db60beb7feb3a9edad58506e909'],
    ]) {
      const helper = extractPowerShellFunction(source, signature);
      if (createHash('sha256').update(helper).digest('hex') !== digest) {
        findings.push(finding('starfield-launcher-game-observation-estate-not-closed',
          'Starfield2VR observations must retain the reviewed read-only fixed executable and bounded Steam manifest helpers.', path));
      }
    }
    for (const statement of [
      '$gameExecutableObservation = Get-StarfieldGameObservation -GameRoot $gameInstallationRoot',
      '$gameDistributionObservation = Get-StarfieldDistributionObservation -GameRoot $gameInstallationRoot',
    ]) {
      requireExecutableStatementWithin(findings, executableRows, statement, 1, ["if ($selectedProvider -eq 'starfield2vr') {"],
        'starfield-launcher-game-observation-not-bound', 'The fixed observations must feed the canonical decision for the fourth provider.', path);
    }
  }
  requireUniqueExecutableAssignment(
    findings, executableRows, 'performanceModeScript',
    "$performanceModeScript = Join-Path $repositoryRoot 'scripts\\windows\\starfield-vr-performance-mode.ps1'",
    'starfield-launcher-performance-mode-binding-not-immutable',
    'The performance helper binding must have exactly one executable assignment to the reviewed repository-local script.', path,
  );
  requireUniqueExecutableAssignment(
    findings, executableRows, 'powershellExecutable',
    "$powershellExecutable = Join-Path $PSHOME 'powershell.exe'",
    'starfield-launcher-powershell-binding-not-immutable',
    'The PowerShell host binding must have exactly one executable assignment to the canonical host.', path,
  );
  requireExecutableStatement(
    findings, executableRows, '$verifiedWorkingDirectory = [System.IO.Path]::GetDirectoryName($launchExecutable)', 0,
    'starfield-launcher-verified-working-directory-not-top-level',
    'The writable game root must be derived from the verified executable at the reviewed top-level launch boundary.',
    path,
  );
  requireExecutableStatement(
    findings, executableRows, '$workingDirectory = $verifiedWorkingDirectory', 0,
    'starfield-launcher-working-directory-not-verified',
    'The launch working directory must remain the verified executable directory.',
    path,
  );
  requireExecutableStatement(
    findings, executableRows, 'if ($ReadinessOnly) {', 0,
    'starfield-launcher-readiness-gate-not-executable',
    'Readiness-only mode must remain an executable top-level launch gate.',
    path,
  );
  requireExecutableStatement(
    findings, executableRows, 'if (-not $decision.ok) {', 0,
    'starfield-launcher-decision-gate-not-executable',
    'The canonical decision must remain an executable top-level gate before any game launch.',
    path,
  );
  requireExecutableStatement(
    findings, executableRows, '$launchExecutable = (Resolve-Path -LiteralPath $gameLaunchPath).Path', 0,
    'starfield-launcher-verified-executable-not-top-level',
    'The verified launch executable must be resolved at the reviewed top-level launch boundary.',
    path,
  );
  requireExecutableStatement(
    findings, executableRows, "if ($decision.action -eq 'LAUNCH_VORPX') {", 0,
    'starfield-launcher-vorpx-gate-not-executable',
    'The vorpX companion must remain behind the executable canonical action gate.',
    path,
  );
  const gameStartAtReviewedBoundary = executableRows.some((row) =>
    row.depthBefore === 1
    && row.enclosingBlocks.at(-1) === 'try {'
    && (
      row.code === '$gameProcess = Start-Process -FilePath $launchExecutable -WorkingDirectory $workingDirectory -PassThru'
      || "$gameProcess = Start-StarfieldWithMetaAirLinkIsolation -ExecutablePath $launchExecutable -WorkingDirectory $workingDirectory" === row.code
      || "$gameProcess = Start-StarfieldWithMetaAirLinkIsolation -ExecutablePath $launchExecutable -WorkingDirectory $workingDirectory -VisualTelemetry $(if ($performanceMode) { $performanceMode.visualTelemetry } else { $null })" === row.code
    ));
  if (!gameStartAtReviewedBoundary) {
    findings.push(finding(
      'starfield-launcher-game-start-not-top-level',
      'The game process must start directly, or enter the reviewed Meta Air Link isolation helper, inside the top-level launch try/catch boundary.',
      path,
    ));
  }
  requireExecutableStatementWithin(
    findings, executableRows, '$performanceJson = & $powershellExecutable -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $performanceModeScript -Action Enter -WorkspaceRoot $workspaceRoot -GameRoot $workingDirectory -Provider $selectedProvider -ProfilePath ([string]$profileObservation.path) -ProfileSha256 ([string]$profileObservation.sha256) -LaunchSessionId $launchSessionId -SourceHead $sourceHead 2>&1 | Out-String', 2,
    ["if ($decision.action -eq 'LAUNCH_MUTAR_OPENXR') {", 'try {'],
    'starfield-launcher-performance-enter-not-bounded',
    'MutaR performance entry must remain inside the canonical action gate and its fail-closed try/catch.',
    path,
  );
  requireExecutableStatementWithin(
    findings, executableRows, '& $powershellExecutable -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $performanceModeScript -Action Restore -SessionPath ([string]$performanceMode.sessionPath) | Out-Null', 2,
    ['catch {', 'if ($performanceMode -and $performanceMode.sessionPath) {'],
    'starfield-launcher-performance-restore-not-bounded',
    'MutaR performance rollback must remain inside the game-launch failure path.',
    path,
  );
  requireExecutableStatementWithin(
    findings, executableRows, '$guardianJson = & $powershellExecutable -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $performanceModeScript -Action StartGuard -SessionPath ([string]$performanceMode.sessionPath) -GameProcessId ([int]$gameProcess.Id) 2>&1 | Out-String', 2,
    ['if ($performanceMode -and $performanceMode.sessionPath) {', 'try {'],
    'starfield-launcher-performance-guardian-not-bounded',
    'MutaR telemetry startup must remain behind the proven performance-session gate and the fixed StartGuard helper boundary.',
    path,
  );
  requireClosedProcessEstate(findings, executableRows, path, source);

  forbid(findings, source, /Invoke-Expression|Invoke-Command|ScriptBlock::Create/i,
    'starfield-launcher-dynamic-execution-forbidden', 'Dynamic PowerShell execution is forbidden.', path);
  forbid(findings, executableRows.map((row) => row.structural).join('\n'),
    /\b(?:Start-Job|Start-ThreadJob|Invoke-Item)\b|System\.Diagnostics\.Process|WScript\.Shell/i,
    'starfield-launcher-alternate-process-authority-forbidden',
    'Alternate process-launch authority is outside the closed Starfield VR launcher estate.', path);
  forbid(findings, source, /Invoke-WebRequest|Start-BitsTransfer|Expand-Archive|Copy-Item/i,
    'starfield-launcher-download-install-authority-forbidden', 'Download, archive or copy/install authority is outside the launcher.', path);
  forbid(findings, source, /Set-ItemProperty|New-ItemProperty|Remove-ItemProperty/i,
    'starfield-launcher-configuration-mutation-forbidden', 'Registry or provider configuration mutation is outside the launcher.', path);
  forbid(findings, source, /Restart-Computer|shutdown\.exe|schtasks(?:\.exe)?|Register-ScheduledTask|Start-Service|Stop-Service/i,
    'starfield-launcher-system-authority-forbidden', 'Restart, task or service authority is outside the launcher.', path);
  forbid(findings, source, /\bgit(?:\.exe)?\s+(?:push|reset|clean|rebase|checkout|switch|merge|stash)\b/i,
    'starfield-launcher-git-mutation-forbidden', 'Git mutation is forbidden in the launcher.', path);
  forbid(findings, source, /Set-Content\s+-LiteralPath\s+\$observationsPath\s+-Encoding\s+UTF8/i,
    'starfield-launcher-observation-bom-regression', 'Windows PowerShell UTF8 Set-Content must not reintroduce a BOM into decision observations.', path);
  forbid(findings, source, /Start-Process\s+-FilePath\s+['"][^'"]*(?:Starfield\.exe|sfse_loader\.exe)['"]/i,
    'starfield-launcher-direct-game-path-forbidden', 'A literal direct game launch may not bypass the verified profile and decision policy.', path);
}

export function analyzeWindowsAuthorityStarfieldVrLauncherReviewV1(input = {}) {
  const repository = text(input.repository);
  const sourceHead = text(input.sourceHead).toLowerCase();
  const paths = escalationPaths(input.analysis);
  if (repository !== 'Cheekyfellastef/stephan-os' || !EXACT_HEAD.test(sourceHead) || paths.length !== 1) {
    return Object.freeze({
      eligible: false,
      clean: false,
      findings: Object.freeze([]),
      reviewedPaths: Object.freeze([]),
      proofRefs: Object.freeze([]),
      finalVerdict: 'WINDOWS_AUTHORITY_STARFIELD_VR_LAUNCHER_SPECIALIST_NOT_ELIGIBLE',
    });
  }

  const sources = Array.isArray(input.sources) ? input.sources : [];
  const findings = [];
  const proofRefs = [];
  const path = paths[0];
  const candidates = sources.filter((source) => source?.path === path);
  if (candidates.length !== 1 || !exactSource(candidates[0], repository, sourceHead, path)) {
    findings.push(finding(
      'windows-authority-source-evidence-invalid',
      'Exactly one immutable exact-head source record is required for the Starfield VR launcher.',
      path,
    ));
  } else {
    reviewLauncher(candidates[0].content, path, findings);
    proofRefs.push('proofs/windows-authority-starfield-vr-launcher/' + path + '@' + sourceHead + '#' + candidates[0].blobSha + ':' + candidates[0].size);
  }

  const clean = findings.length === 0;
  return Object.freeze({
    eligible: true,
    clean,
    findings: Object.freeze(findings),
    reviewedPaths: Object.freeze(paths),
    proofRefs: Object.freeze(proofRefs),
    finalVerdict: clean
      ? 'WINDOWS_AUTHORITY_STARFIELD_VR_LAUNCHER_SPECIALIST_CLEAN'
      : 'WINDOWS_AUTHORITY_STARFIELD_VR_LAUNCHER_SPECIALIST_FINDINGS',
  });
}

// Continuation of the original #1574 / PR2464 Starfield specialist. This is a
// source-only profile for PR3550 on its existing consumer branch. It is not a
// general PowerShell reviewer, native provider qualification, or a merge route.
// Whole-source pins bind the independently inspected estate; executable guards
// below describe the security-relevant behavior and fail named hostile tests.
// The trusted hosted wrapper supplies current head/base/lineage and sources.
// Neither a local call nor a fixture is an authenticated review receipt.
export const WINDOWS_AUTHORITY_STARFIELD_VR_FOUR_CARD_PATHS_V1 = Object.freeze([
  'scripts/windows/Test-StarfieldMonitorSplash.ps1',
  'scripts/windows/install-starfield-vr-desktop-shortcut.ps1',
  'scripts/windows/launch-starfield-vr-with-splash.ps1',
  'scripts/windows/launch-starfield-vr.ps1',
]);
export const WINDOWS_AUTHORITY_STARFIELD_VR_FOUR_CARD_SOURCE_PATHS_V1 = Object.freeze([
  ...WINDOWS_AUTHORITY_STARFIELD_VR_FOUR_CARD_PATHS_V1,
  'scripts/starfield-vr-launch-decision.mjs',
  'shared/agents/starfieldVrLaunchPolicy.mjs',
  'scripts/starfield-vr-provider-slot.mjs',
  'scripts/starfield-vr-updates.mjs',
  'shared/agents/starfieldVrUpdatesV1.mjs',
]);
export const WINDOWS_AUTHORITY_STARFIELD_VR_FOUR_CARD_BLOBS_V1 = Object.freeze({
  'scripts/windows/Test-StarfieldMonitorSplash.ps1': 'c96d56b2e48ab6547fc89af6c2085bd582d76d52',
  'scripts/windows/install-starfield-vr-desktop-shortcut.ps1': 'c019507a7a8e1bed50db29f18e4016f2995f1fad',
  'scripts/windows/launch-starfield-vr-with-splash.ps1': '26ebb2d54bf119bb9199a211a006ae166b04c87a',
  'scripts/windows/launch-starfield-vr.ps1': '4be4d8f96f6a41a53d79fd24e49bab39f92d801b',
  'scripts/starfield-vr-launch-decision.mjs': '2abe6734d54db14a96f151879dfcd4f7e6436543',
  'shared/agents/starfieldVrLaunchPolicy.mjs': '8f65c7157d086d122a3ba8a3b01053016de4d013',
  'scripts/starfield-vr-provider-slot.mjs': '777a2439927bc113234bc404d0859aec78ce0ca9',
  'scripts/starfield-vr-updates.mjs': '743c56a30d79e183e2681c16e907ba43c20cd250',
  'shared/agents/starfieldVrUpdatesV1.mjs': 'cba4ad7d365d2e1cb8990598e68745c3c77340c0',
});
const FOUR_CARD_REPOSITORY = 'Cheekyfellastef/stephan-os';
const FOUR_CARD_BRANCH = 'starfield/paired-owner-integration';
const FOUR_CARD_AUTHORITY_BOUNDARY = Object.freeze({
  sourceMutationAllowed: false,
  mergeAuthority: false,
  runtimeMutationAllowed: false,
  providerQualificationAuthority: false,
  qualifiedReviewerEnrollmentAuthority: false,
  nativeDeviceCommissioned: false,
});

function fourCardInertData(value, seen = new Set(), depth = 0) {
  if (value === null || ['string', 'boolean'].includes(typeof value)) return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value !== 'object' || types.isProxy(value) || depth > 12 || seen.size >= 512 || seen.has(value)) return false;
  const array = Array.isArray(value);
  if (Object.getPrototypeOf(value) !== (array ? Array.prototype : Object.prototype)) return false;
  const keys = Reflect.ownKeys(value);
  if (keys.length > 128 || (array && keys.length !== value.length + 1)) return false;
  seen.add(value);
  for (const key of keys) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (typeof key !== 'string' || !descriptor || !Object.hasOwn(descriptor, 'value')) return false;
    if (array && key === 'length') continue;
    if (!descriptor.enumerable || (array && !/^(0|[1-9][0-9]*)$/.test(key))
      || !fourCardInertData(descriptor.value, seen, depth + 1)) return false;
  }
  if (array && Array.from({ length: value.length }, (_, i) => Object.hasOwn(value, String(i))).some(found => !found)) return false;
  return true;
}
function fourCardRecord(value, fields) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && Object.getPrototypeOf(value) === Object.prototype
    && fields.every(field => Object.hasOwn(value, field));
}
function fourCardExactEscalation(analysis) {
  const paths = WINDOWS_AUTHORITY_STARFIELD_VR_FOUR_CARD_PATHS_V1;
  if (!fourCardRecord(analysis, ['schemaVersion', 'findings', 'counts', 'verdict'])
    || analysis.schemaVersion !== 'stephanos.independent-security-analysis.v1'
    || analysis.verdict !== 'findings' || (Object.hasOwn(analysis, 'clean') && analysis.clean !== false)
    || !Array.isArray(analysis.findings) || analysis.findings.length !== paths.length
    || !fourCardRecord(analysis.counts, ['P0', 'P1', 'P2']) || Object.keys(analysis.counts).length !== 3
    || analysis.counts.P0 !== 4 || analysis.counts.P1 !== 0 || analysis.counts.P2 !== 0) return false;
  const observed = [];
  for (const row of analysis.findings) {
    if (!fourCardRecord(row, ['severity', 'code', 'path']) || row.severity !== 'P0'
      || row.code !== 'unsupported-high-risk-surface' || !paths.includes(row.path)) return false;
    observed.push(row.path);
  }
  return new Set(observed).size === paths.length;
}
function fourCardExactLineage(lineage, sourceHead, baseSha) {
  if (!fourCardRecord(lineage, ['schemaVersion', 'repository', 'sourceHead', 'sourceCommitSha', 'baseSha',
    'liveMainBeforeSha', 'liveMainAfterSha', 'parents', 'comparison'])
    || lineage.schemaVersion !== 'stephanos.windows-authority-reconciliation-lineage.v1'
    || lineage.repository !== FOUR_CARD_REPOSITORY || lineage.sourceHead !== sourceHead
    || lineage.sourceCommitSha !== sourceHead || lineage.baseSha !== baseSha
    || lineage.liveMainBeforeSha !== baseSha || lineage.liveMainAfterSha !== baseSha
    || !Array.isArray(lineage.parents) || lineage.parents.length < 1 || lineage.parents.length > 8
    || lineage.parents.some(parent => typeof parent !== 'string' || !EXACT_HEAD.test(parent) || parent === sourceHead)
    || new Set(lineage.parents).size !== lineage.parents.length
    || !fourCardRecord(lineage.comparison, ['status', 'aheadBy', 'behindBy', 'baseCommitSha', 'mergeBaseCommitSha'])) return false;
  const comparison = lineage.comparison;
  return comparison.status === 'ahead' && Number.isSafeInteger(comparison.aheadBy) && comparison.aheadBy > 0
    && comparison.behindBy === 0 && comparison.baseCommitSha === baseSha && comparison.mergeBaseCommitSha === baseSha;
}
function fourCardResult(eligible, findings = [], proofRefs = []) {
  const clean = eligible && findings.length === 0;
  return Object.freeze({
    schemaVersion: 'stephanos.windows-authority-specialist-review.v1',
    eligible, clean, findings: Object.freeze(findings),
    reviewedPaths: eligible ? WINDOWS_AUTHORITY_STARFIELD_VR_FOUR_CARD_SOURCE_PATHS_V1 : Object.freeze([]),
    proofRefs: Object.freeze(clean ? proofRefs : []),
    ...FOUR_CARD_AUTHORITY_BOUNDARY,
    finalVerdict: !eligible ? 'WINDOWS_AUTHORITY_STARFIELD_VR_FOUR_CARD_NOT_ELIGIBLE'
      : clean ? 'WINDOWS_AUTHORITY_STARFIELD_VR_FOUR_CARD_SOURCE_CLEAN' : 'WINDOWS_AUTHORITY_STARFIELD_VR_FOUR_CARD_FINDINGS',
  });
}
function fourCardRequire(findings, condition, code, summary, path) {
  if (!condition) findings.push(finding('starfield-four-card-' + code, summary, path));
}
function fourCardPsRows(source, functionName = '') {
  const rows = parsePowerShellExecutableLines(source);
  if (!functionName) return rows;
  const signature = 'function ' + functionName + ' {';
  return rows.filter(row => row.code === signature || row.enclosingBlocks.includes(signature));
}
function fourCardPsGuards(source, path, findings, functionName, guards) {
  const rows = fourCardPsRows(source, functionName);
  for (const [statement, code] of guards) fourCardRequire(findings, rows.some(row => row.code === statement), code,
    'The reviewed ' + (functionName || 'top-level') + ' executable boundary must retain: ' + statement, path);
}
function fourCardPsOrder(source, path, findings, functionName, statements, code) {
  const rows = fourCardPsRows(source, functionName).map(row => row.code);
  let cursor = -1;
  const ordered = statements.every(statement => {
    cursor = rows.findIndex((row, index) => index > cursor && row === statement);
    return cursor >= 0;
  });
  fourCardRequire(findings, ordered, code,
    'The reviewed process/custody guards must execute before the effect in ' + functionName + '.', path);
}
function fourCardJsLines(source) {
  // This is deliberately not advertised as a general JavaScript parser. The
  // exact full-source pin is mandatory. Ignore ordinary comment-only guards so
  // regressions cannot make a deleted executable check look retained in tests.
  let block = false;
  return source.split(/\r?\n/).flatMap(line => {
    const trimmed = line.trim();
    if (block) { if (trimmed.includes('*/')) block = false; return []; }
    if (trimmed.startsWith('/*')) { block = !trimmed.includes('*/'); return []; }
    return !trimmed || trimmed.startsWith('//') ? [] : [trimmed];
  });
}
function fourCardJsGuards(source, path, findings, guards) {
  const lines = fourCardJsLines(source);
  for (const [statement, code] of guards) fourCardRequire(findings, lines.includes(statement), code,
    'The independently reviewed source must retain its executable guard: ' + statement, path);
}
function fourCardJsFunctionLines(source, signature) {
  // The reviewed functions have a top-level closing brace. This bounded slice
  // does not admit arbitrary JS: exact complete source pins remain mandatory.
  const start = source.indexOf(signature);
  if (start < 0 || source.indexOf(signature, start + 1) >= 0) return [];
  const end = source.indexOf('\n}', start + signature.length);
  return end < 0 ? [] : fourCardJsLines(source.slice(start, end + 2));
}

function reviewFourCardShortcut(source, path, findings) {
  const rows = fourCardPsRows(source);
  for (const [name, statement] of [
    ['repositoryRoot', "$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\\..')).Path"],
    ['splashLauncherScript', "$splashLauncherScript = Join-Path $repositoryRoot 'scripts\\windows\\launch-starfield-vr-with-splash.ps1'"],
    ['powershellExecutable', "$powershellExecutable = Join-Path $env:SystemRoot 'System32\\WindowsPowerShell\\v1.0\\powershell.exe'"],
    ['shortcutPath', "$shortcutPath = Join-Path $desktopPath 'Starfield VR.lnk'"],
  ]) requireUniqueExecutableAssignment(findings, rows, name, statement,
    'starfield-four-card-shortcut-fixed-binding', 'Shortcut executable, source and output bindings must remain unique and fixed.', path);
  const gate = "if ($PSCmdlet.ShouldProcess($shortcutPath, 'Create or update Starfield VR desktop shortcut')) {";
  for (const statement of [
    '$shell = New-Object -ComObject WScript.Shell', '$shortcut = $shell.CreateShortcut($shortcutPath)',
    '$shortcut.TargetPath = $powershellExecutable', '$shortcut.Arguments = $arguments', '$shortcut.Save()',
  ]) requireExecutableStatementWithin(findings, rows, statement, 1, [gate],
    'starfield-four-card-shortcut-mutation-gate', 'Only the fixed desktop shortcut may be mutated, inside ShouldProcess.', path);
  fourCardPsGuards(source, path, findings, '', [
    ['[CmdletBinding(SupportsShouldProcess = $true)]', 'shortcut-shouldprocess'],
    ["if ($sourceHead.Length -ne 40 -or $sourceHead -notmatch '^[a-f0-9]{40}') {", 'shortcut-source-head'],
    ['$dirtyShortcutSource = (& git -C $repositoryRoot status --porcelain --untracked-files=no -- $shortcutSourcePaths 2>$null | Out-String).Trim()', 'shortcut-source-custody'],
    ['if ($LASTEXITCODE -ne 0) {', 'shortcut-git-failure'], ['if ($dirtyShortcutSource) {', 'shortcut-dirty-source'],
    ['$splashLauncherSha256 = (Get-FileHash -LiteralPath $splashLauncherScript -Algorithm SHA256).Hash.ToLowerInvariant()', 'shortcut-splash-digest'],
    ["$proofPath = Join-Path $proofRoot 'starfield-vr-shortcut-install-current.json'", 'shortcut-proof-path'],
    ["created = if ($WhatIfPreference) { $false } else { Test-Path -LiteralPath $shortcutPath -PathType Leaf }", 'shortcut-preview-truth'],
  ]);
  const closure = source.match(/\$shortcutSourcePaths = @\(([\s\S]*?)\n\)/)?.[1]
    .split(/\r?\n/).map(line => line.trim().replace(/^'|'[,]?$/g, '')).filter(Boolean) || [];
  const expected = [
    'scripts/windows/install-starfield-vr-desktop-shortcut.ps1',
    'scripts/windows/launch-starfield-vr-with-splash.ps1',
    'scripts/windows/launch-starfield-vr.ps1',
    'scripts/starfield-vr-provider-slot.mjs',
    'shared/agents/starfieldVrLaunchPolicy.mjs',
    'scripts/starfield-vr-updates.mjs',
    'shared/agents/starfieldVrUpdatesV1.mjs',
  ];
  fourCardRequire(findings, JSON.stringify(closure) === JSON.stringify(expected), 'shortcut-dependency-estate',
    'Shortcut source custody must cover the fixed seven runtime, policy and updater files in the canonical order.', path);
  forbid(findings, source, /Invoke-Expression|Invoke-Command|Start-Process|Start-Job|ScriptBlock::Create|Restart-Computer|Register-ScheduledTask/i,
    'starfield-four-card-shortcut-unrelated-execution', 'Shortcut installation grants no game, task or arbitrary shell execution.', path);
}

function reviewFourCardSplash(source, path, findings) {
  const rows = fourCardPsRows(source);
  const structural = rows.map(row => row.structural).join('\n');
  for (const [name, statement] of [
    ['launcherScript', "$launcherScript = Join-Path $repositoryRoot 'scripts\\windows\\launch-starfield-vr.ps1'"],
    ['providerSlotScript', "$providerSlotScript = Join-Path $repositoryRoot 'scripts\\starfield-vr-provider-slot.mjs'"],
    ['updatesScript', "$updatesScript = Join-Path $repositoryRoot 'scripts\\starfield-vr-updates.mjs'"],
    ['nodeExecutable', "$nodeExecutable = 'C:\\Program Files\\nodejs\\node.exe'"],
    ['powershellExecutable', "$powershellExecutable = Join-Path $env:SystemRoot 'System32\\WindowsPowerShell\\v1.0\\powershell.exe'"],
  ]) requireUniqueExecutableAssignment(findings, rows, name, statement,
    'starfield-four-card-splash-fixed-binding', 'All splash execution adapters must remain uniquely bound to the reviewed local host and scripts.', path);
  fourCardPsGuards(source, path, findings, 'New-MonitorProcessStartInfo', [
    ["$info.Arguments = (($Arguments | ForEach-Object { [Stephanos.Starfield.MonitorPipe]::QuoteArgument($_) }) -join ' ')", 'process-argument-quoting'],
    ['$info.UseShellExecute = $false', 'process-shell-disabled'], ['$info.CreateNoWindow = $true', 'process-hidden'],
    ['$info.RedirectStandardInput = $true', 'process-stdin'], ['$info.RedirectStandardOutput = $true', 'process-stdout'],
    ['$info.RedirectStandardError = $true', 'process-stderr'],
  ]);
  fourCardPsGuards(source, path, findings, 'Start-MonitorProcess', [
    ['if ($started) { $splashOwnedChildren.Add($Process) }', 'process-owned-child'],
    ['try { [Console]::InputEncoding = $previousEncoding }', 'process-encoding-restoration'],
    ['try { $Process.StandardInput.Close() } catch {}', 'process-failed-start-input-close'],
  ]);
  const timerStart = /^\$(?:focusRetryTimer|checkTimer|slotPollTimer|readinessPollTimer|launchDelayTimer|launchPollTimer|finishTimer|monitorPollTimer|updatesPollTimer)\.Start\(\)$/;
  const starts = rows.filter(row => /\$[A-Za-z][A-Za-z0-9_]*\.Start\(\)/i.test(row.structural) && !timerStart.test(row.code));
  const expectedStarts = [
    ['Start-MonitorProcess', '$started = $Process.Start()'],
    ['Start-StarfieldVrLauncherProcess', '[void]$process.Start()'],
    ['Start-ProviderSlotProcess', '[void]$process.Start()'],
  ];
  fourCardRequire(findings, starts.length === expectedStarts.length && expectedStarts.every(([name, statement]) =>
    starts.some(row => row.code === statement && row.enclosingBlocks.includes('function ' + name + ' {'))),
  'splash-process-estate', 'The complete .NET process-start estate is the owned monitor adapter, fixed launcher and fixed provider slot.', path);
  const aer = '$process = Start-Process -FilePath $powershellExecutable -ArgumentList $arguments -WorkingDirectory $repositoryRoot -WindowStyle Hidden -RedirectStandardOutput $stdoutPath -RedirectStandardError $stderrPath -PassThru';
  const powershellStarts = rows.filter(row => /\bStart-Process\b/i.test(row.structural));
  fourCardRequire(findings, powershellStarts.length === 1 && powershellStarts[0].code === aer
    && powershellStarts[0].enclosingBlocks.includes('function Start-AerObserveProcess {'),
  'splash-aer-process-estate', 'Exactly one fixed file-backed AER Observe child remains admitted; no additional PowerShell process estate is granted.', path);
  const calls = rows.filter(row => /(^|[=;(]\s*)&\s+\$/i.test(row.structural));
  fourCardRequire(findings, calls.length === 1 && calls[0].code === '$json = & $powershellExecutable -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $aerObserveScript -ValidateOnly 2>&1 | Out-String',
    'splash-call-estate', 'The sole call operator is the fixed read-only AER validator.', path);
  fourCardPsOrder(source, path, findings, 'Start-ProviderSlotProcess', [
    "if (Get-Process -Name 'Starfield' -ErrorAction SilentlyContinue) {", 'if (-not (Test-MonitorProviderCustody)) {',
    '$startInfo.FileName = $nodeExecutable', '$startInfo.UseShellExecute = $false', '[void]$process.Start()', '$splashOwnedChildren.Add($process)',
  ], 'slot-admission-before-start');
  fourCardPsGuards(source, path, findings, 'Test-MonitorProviderCustody', [
    ["if ($receipt.PSObject.Properties[$name].Value -isnot [bool]) { throw ('monitor-custody-boolean-invalid:' + $name) }", 'custody-boolean-types'],
    ['$monitorState.DurableCustodyReleased = $receipt.allowed -and $receipt.providerSlotReleased -and $receipt.observationsCurrent', 'custody-release-proof'],
    ["$monitorState.DurableCustodyReason = 'monitor-custody-inspection-failed'", 'custody-failure-hold'],
  ]);
  fourCardPsGuards(source, path, findings, 'Test-ProviderPackageStaged', [
    ["if ($Provider -eq 'starfield2vr') { return $false }", 'fourth-card-native-hold'],
  ]);
  fourCardPsGuards(source, path, findings, 'Start-ProviderRoute', [
    ['if ($processState.CloseRequested -or $processState.ProviderBusy -or $monitorState.Process -or -not $monitorState.ProviderSlotReleased -or -not $monitorState.DurableCustodyReleased) { return }', 'provider-route-custody'],
    ['if (-not (Disable-SimulatedAirLinkForRealLaunch)) {', 'provider-route-real-readiness'],
    ['$processState.Slot = Start-ProviderSlotProcess -Provider $Provider', 'provider-route-fixed-slot'],
  ]);
  fourCardPsGuards(source, path, findings, 'Exit-StarfieldSplashOwner', [
    ['foreach ($child in @($Children.ToArray())) {', 'owner-child-only-cleanup'],
    ['while (-not $child.HasExited) { [void]$child.WaitForExit(1000) }', 'owner-wait-for-child'],
    ['$Children.Clear()', 'owner-clear-set'], ['$Mutex.ReleaseMutex()', 'owner-mutex-release'],
  ]);
  fourCardPsGuards(source, path, findings, 'Start-UpdatesAction', [
    ["[Parameter(Mandatory)][ValidateSet('status', 'check', 'automatic', 'rollback', 'pin', 'unpin', 'experimental-on', 'experimental-off')][string]$Action,", 'updates-action-estate'],
    ["[ValidateSet('', 'mutar-openxr', 'starfield2vr')][string]$Provider = ''", 'updates-provider-estate'],
    ["$arguments = @($updatesScript, '--action', $Action)", 'updates-fixed-arguments'],
    ["if ($Provider) { $arguments += @('--provider', $Provider) }", 'updates-bounded-provider-argument'],
    ['$process.StartInfo = New-MonitorProcessStartInfo -Executable $nodeExecutable -Arguments $arguments', 'updates-fixed-process-adapter'],
    ['$start = Start-MonitorProcess -Process $process', 'updates-owned-process'],
    ['$updatesState.Pipe = New-Object Stephanos.Starfield.MonitorPipe($process)', 'updates-drained-output'],
    ['$updatesPollTimer.Start()', 'updates-asynchronous-poll'],
    ['-not $monitorState.ProviderSlotReleased -or -not (Test-MonitorProviderCustody) -or', 'updates-rollback-custody'],
    ["(Get-Process -Name 'Starfield' -ErrorAction SilentlyContinue))) {", 'updates-rollback-game-hold'],
  ]);
  fourCardPsGuards(source, path, findings, 'ConvertFrom-UpdatesProjection', [
    ["if (-not $Line -or $Line.Length -gt 32768) { throw 'updates-response-size-invalid' }", 'updates-wire-bound'],
    ["$result.ok -isnot [bool] -or $result.status -isnot [string] -or $result.detail -isnot [string] -or", 'updates-result-types'],
    ["$provider.pinned -isnot [bool] -or $provider.experimentalOptIn -isnot [bool] -or", 'updates-channel-types'],
    ["$provider.canRollback -isnot [bool]) { throw 'updates-provider-response-invalid' }", 'updates-rollback-type'],
  ]);
  fourCardRequire(findings, !fourCardPsRows(source, 'Start-UpdatesAction').some(row => /WaitForExit|\.Wait\(|ReadToEnd/.test(row.structural))
    && !fourCardPsRows(source, 'Start-ProviderRoute').some(row => /updatesState/.test(row.code)),
  'updates-never-block-play', 'Background update preparation must not synchronously wait or become a provider launch prerequisite.', path);
  fourCardPsGuards(source, path, findings, '', [
    ["$Starfield2VrProfilePath = Join-Path $workspaceRoot 'vr\\starfield-vr-launch-profile-starfield2vr.json'", 'fourth-card-profile'],
    ["Start-UpdatesAction -Action 'automatic'", 'updates-automatic-discovery'],
    ["if (-not $drained -or $updatesState.Pipe.Fault -or $updatesState.Lines.Count -ne 1) { throw 'updates-result-incomplete' }", 'updates-complete-response'],
    ["if ($updatesState.Process.ExitCode -ne 0 -and $updatesState.Projection.ok) { throw 'updates-exit-result-mismatch' }", 'updates-exit-truth'],
    ['[void]$splashOwnedChildren.Remove($updatesState.Process)', 'updates-child-release'],
    ['$updatesState.Pipe.Dispose()', 'updates-pipe-disposal'],
    ['Exit-StarfieldSplashOwner -Mutex $splashOwner -Children $splashOwnedChildren', 'splash-owner-finally'],
  ]);
  forbid(findings, structural, /Invoke-Expression|Invoke-Command|Start-Job|Start-ThreadJob|Stop-Process|Invoke-Item|Register-ScheduledTask|Restart-Computer|\.Kill\(/i,
    'starfield-four-card-splash-unrelated-authority', 'The splash must not gain arbitrary shell, task, host restart or process-kill authority.', path);
  forbid(findings, source, /Invoke-WebRequest|Invoke-RestMethod|Start-BitsTransfer|Expand-Archive|Copy-Item|starfield\.exe/i,
    'starfield-four-card-splash-install-or-direct-launch', 'Package acquisition/install and direct game launch remain outside the splash.', path);
}

function reviewFourCardDecision(source, path, findings) {
  fourCardJsGuards(source, path, findings, [
    ["import { readFile } from 'node:fs/promises';", 'decision-read-only-import'],
    ["process.stdout.write(`${JSON.stringify(evaluateStarfieldVrLaunch(profile, observations))}\\n`);", 'decision-canonical-policy'],
  ]);
  forbid(findings, source, /node:(?:child_process|net|http|https)|\b(?:writeFile|rename|unlink|rm|copyFile|spawn|execFile)\s*\(/,
    'starfield-four-card-decision-side-effect', 'The decision CLI reads the profile/observation JSON and cannot execute or mutate runtime state.', path);
}
function reviewFourCardLaunchPolicy(source, path, findings) {
  fourCardJsGuards(source, path, findings, [
    ['export function inspectStarfield2VrNativeQualification() {', 'native-qualification-no-input'],
    ['return Object.freeze({ ok: false, blocker: STARFIELD2VR_NATIVE_QUALIFICATION_BLOCKER, ownerGoal: 1904 });', 'native-qualification-unavailable'],
    ['const nativeQualification = inspectStarfield2VrNativeQualification();', 'launch-native-qualification-gate'],
    ["addBlocker(blockers, nativeQualification.ok !== true, nativeQualification.blocker);", 'launch-native-qualification-enforced'],
    ["addBlocker(blockers, observations.gameDistribution !== 'steam', 'starfield2vr-steam-installation-not-proven');", 'launch-distribution-binding'],
    ["addBlocker(blockers, !exactFileMatches(gameExecutable, observations.gameExecutable), 'starfield2vr-game-identity-mismatch');", 'launch-game-binding'],
    ['action = STARFIELD_VR_LAUNCH_ACTIONS.STARFIELD2VR;', 'launch-fourth-action'],
    ['action = STARFIELD_VR_LAUNCH_ACTIONS.MUTAR_OPENXR;', 'launch-mutar-action'],
    ['action = STARFIELD_VR_LAUNCH_ACTIONS.VORPX;', 'launch-vorpx-action'],
    ['if (blockers.length > 0) action = STARFIELD_VR_LAUNCH_ACTIONS.BLOCKED;', 'launch-fail-closed'],
    ["addBlocker(blockers, proof.checks?.[check] !== true, 'starfield2vr-qualification-check-not-proven:' + check);", 'qualification-scalar-checks'],
  ]);
  forbid(findings, source, /node:(?!path)|\b(?:fetch|spawn|execFile|writeFile|copyFile)\s*\(/,
    'starfield-four-card-launch-policy-side-effect', 'The canonical launch policy stays a pure identity/qualification predicate.', path);
}

function reviewFourCardProviderSlot(source, path, findings) {
  fourCardJsGuards(source, path, findings, [
    ["const ALLOWED_PROVIDERS = new Set(['vorpx', 'mutar-openxr', 'starfield2vr']);", 'slot-provider-estate'],
    ["'injection-proxy': 'dxgi.dll',", 'slot-injection-target'], ["'openxr-loader': 'openxr_loader.dll',", 'slot-loader-target'],
    ["requireCondition(normalized(gameExecutablePath) === normalized(path.join(gameRoot, 'Starfield.exe')), 'game-executable-path-not-fixed');", 'slot-game-path'],
    ["requireCondition(await sha256File(gameExecutablePath) === gameExecutableSha256, 'game-executable-hash-mismatch');", 'slot-game-digest'],
    ["requireCondition(inside(providerRoot, sourcePath), 'provider-source-outside-cache:' + role);", 'slot-cache-containment'],
    ["requireCondition(sourceHash === expectedHash, 'provider-source-hash-mismatch:' + role);", 'slot-source-digest'],
    ["try { requireCondition(!(await lstat(cursor)).isSymbolicLink(), 'provider-slot-reparse-path-blocked'); }", 'slot-reparse-refusal'],
    ['const native = inspectStarfield2VrNativeQualification();', 'slot-native-qualification'],
    ['requireCondition(native.ok === true, native.blocker);', 'slot-native-qualification-enforced'],
    ["if (transaction.provider === 'starfield2vr' || transaction.previous?.provider === 'starfield2vr') {", 'slot-restoration-native-hold'],
    ["const identity = 'Stephanos.StarfieldVrSlot-' + digest(normalized(await realpath(gameRoot))).slice(0, 40);", 'slot-game-root-mutex'],
    ['const owner = createServer(socket => socket.destroy());', 'slot-data-free-mutex'],
    ['owner.listen({ path: address, exclusive: true }, resolve);', 'slot-exclusive-mutex'],
    ["&& plan.gameRootIdentity === initial.gameRootIdentity, 'provider-slot-lock-identity-changed');", 'slot-locked-identity'],
    ["const info = await lstat(gameRoot, { bigint: true });", 'slot-directory-file-identity'],
    ['const canonical = normalized(await realpath(gameRoot));', 'slot-canonical-game-root-identity'],
    ["return info.dev + ':' + info.ino + ':' + canonical;", 'slot-captured-directory-identity'],
    ["requireCondition(observed.raw === current.raw, 'provider-slot-receipt-concurrent-change');", 'slot-receipt-cas'],
    ['requireCondition(gameContextDigest(await readJson(plan.manifestPath)) === plan.gameContextSha256,', 'slot-context-cas'],
    ['try { await copyFile(source, destination, constants.COPYFILE_EXCL); }', 'slot-preserve-exclusive'],
    ["requireCondition(await sha256File(destination) === expected, 'provider-slot-preserved-hash-mismatch');", 'slot-preserved-digest'],
    ["requireCondition(options.apply === true, 'provider-slot-recovery-required');", 'slot-recovery-apply-gate'],
    ["requireCondition(options.apply === true, 'provider-slot-rollback-apply-required');", 'slot-rollback-apply-gate'],
    ['nativeQualificationProven: false, packagePointerRestored: false, launchAllowed: false }, current);', 'slot-restoration-limited-truth'],
    ["requireCondition(args.operation === 'select', 'provider-slot-operation-ambiguous');", 'slot-command-estate'],
  ]);
  const lines = fourCardJsLines(source);
  const prepared = lines.indexOf("await checkpoint('prepared');");
  const install = lines.indexOf('await publishOwnedImage(plan, current, paths.next, paths.target, row.afterSha256,');
  const committed = lines.indexOf("await checkpoint('committed');");
  fourCardRequire(findings, prepared >= 0 && prepared < install && install < committed
    && lines.includes('await verifyLive(plan, transaction, \'afterSha256\');')
    && lines.includes('if (row.beforeSha256 !== null) await copyPreserved(paths.target, paths.preserved, row.beforeSha256);'),
  'slot-journal-before-mutation', 'Preserved old bytes and PREPARED receipt precede live writes; committed success follows final hashes.', path);
  const publish = fourCardJsFunctionLines(source,
    'async function publishOwnedImage(plan, current, source, target, expected, checkpoint, phase) {');
  fourCardRequire(findings, publish.join('\n').includes([
    'await checkpoint(phase);',
    'await assertCurrentOwned(plan, current);',
    "requireCondition(await sha256File(source) === expected, 'provider-slot-staged-image-changed');",
    'await assertGameRootOwned(plan);',
    'try { await link(source, target); }',
  ].join('\n')) && publish.includes("if (error.code === 'EEXIST') throw new Error('provider-slot-target-concurrent-change');"),
  'slot-publish-rechecks-before-no-clobber', 'Every live image publication must recheck custody, source and directory identity after the effect boundary and atomically refuse an occupied target.', path);
  const custody = fourCardJsFunctionLines(source, 'async function assertCurrentOwned(plan, current) {');
  fourCardRequire(findings, custody[1] === 'await assertGameRootOwned(plan);'
    && custody.at(-2) === 'await assertGameRootOwned(plan);'
    && custody.includes("requireCondition(observed.raw === current.raw, 'provider-slot-receipt-concurrent-change');")
    && custody.includes('requireCondition(gameContextDigest(await readJson(plan.manifestPath)) === plan.gameContextSha256,')
    && custody.includes('requireCondition(await sha256File(plan.gameExecutablePath) === plan.gameExecutableSha256,'),
  'slot-effect-ownership', 'Pre-effect ownership includes the same physical directory, raw journal, manifest game context and executable hash.', path);
  const removal = fourCardJsFunctionLines(source, 'async function removeOwnedFile(filePath, expected, beforeEffect = async () => {}) {');
  fourCardRequire(findings, removal.join('\n').includes([
    "requireCondition(expected !== null && await sha256File(filePath) === expected, 'provider-slot-cleanup-hash-mismatch');",
    'await beforeEffect();', 'await assertNoLinks(filePath);', 'await rm(filePath);',
  ].join('\n')), 'slot-cleanup-owned-effect', 'Deletion may remove only a hash-identified transaction image after fresh ownership and no-link checks.', path);
  forbid(findings, source, /await rename\(\s*(?:paths\.|source\b|target\b)/,
    'starfield-four-card-slot-overwriting-live-rename', 'Live-image publication must not regain overwrite-on-rename semantics; JSON receipt replacement stays separate.', path);
  forbid(findings, source, /node:(?:child_process|http|https)|\b(?:fetch|spawn|execFile|execSync)\s*\(/,
    'starfield-four-card-slot-execution-or-download', 'Provider slot changes only the bounded two-file transaction; it does not download or launch a game.', path);
}

function reviewFourCardUpdatesAdapter(source, path, findings) {
  fourCardJsGuards(source, path, findings, [
    ["const ACTIONS = new Set(['status', 'check', 'automatic', 'rollback', 'pin', 'unpin', 'experimental-on', 'experimental-off']);", 'updates-cli-actions'],
    ["ensure(['--action', '--provider'].includes(key), 'update-argument-not-allowlisted');", 'updates-cli-input-estate'],
    ["ensure(process.platform === 'win32', 'windows-host-required');", 'updates-windows-host'],
    ["return path.join(process.env.USERPROFILE, 'Documents', 'Stephanos-openclaw-workspace', 'vr');", 'updates-canonical-cache'],
    ["try { ensure(!(await lstat(cursor)).isSymbolicLink(), 'update-reparse-path-blocked'); }", 'updates-reparse-refusal'],
    ["ensure(await readFile(manifestPath, 'utf8') === raw, 'provider-cache-concurrent-change');", 'updates-manifest-cas'],
    ['const owner = createServer(socket => socket.destroy());', 'updates-data-free-mutex'],
    ['owner.listen({ path: address, exclusive: true }, resolve);', 'updates-exclusive-mutex'],
    ["redirect: 'error', signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),", 'updates-api-redirect-and-time-bound'],
    ["ensure(redirects < 3 && allowedAssetRedirect(next), 'release-asset-redirect-blocked');", 'updates-asset-redirect-bound'],
    ["&& !parsed.port && ['release-assets.githubusercontent.com', 'objects.githubusercontent.com'].includes(parsed.hostname);", 'updates-asset-redirect-estate'],
    ["ensure(bytes.length === candidate.asset.size, 'release-asset-size-mismatch');", 'updates-asset-byte-identity'],
    ["ensure(sha256(bytes) === candidate.asset.sha256, 'release-asset-hash-mismatch');", 'updates-asset-digest'],
    ["ensure(bytes.length >= 4 && bytes.readUInt32LE(0) === 0x04034b50, 'release-asset-not-zip');", 'updates-asset-zip'],
    ['windowsHide: true, timeout: 10000, maxBuffer: 8192,', 'updates-admission-process-bound'],
    ['&& receipt.readOnly === true && age >= 0 && age < 10000', 'updates-admission-fresh-read-only'],
    ['&& receipt.signalActive === false && receipt.preparePending === false', 'updates-admission-strict-booleans'],
    ["const destination = path.join(vrRoot, 'providers', candidate.provider, 'updates', candidate.asset.sha256);", 'updates-cache-only-stage'],
    ["const archivePath = path.join(destination, 'release.zip');", 'updates-fixed-archive'],
    ["return projectStarfieldVrUpdates(manifest, { now, status: 'BLOCKED', detail: 'native-rollback-execution-not-commissioned' });", 'updates-uncommissioned-rollback-hold'],
    [".filter(selected => action !== 'automatic' || automaticUpdateCheckDue(updates.providers[selected], now, gameIdentity));", 'updates-provider-throttle'],
    ["if (admission.allowed !== true) return projectStarfieldVrUpdates(manifest, { now, status: 'DEFERRED', detail: admission.reason });", 'updates-idle-before-discovery'],
    ["if (beforeDownload.allowed !== true) { state.status = 'DEFERRED'; state.detail = beforeDownload.reason; continue; }", 'updates-idle-before-download'],
    ["if (beforeStaging.allowed !== true) { state.status = 'DEFERRED'; state.detail = beforeStaging.reason; continue; }", 'updates-idle-before-stage'],
    ["candidate.status = 'STAGED_AWAITING_QUALIFICATION';", 'updates-candidate-not-active'],
    ['state.check.outcome = state.status;', 'updates-attempt-terminalization'],
  ]);
  fourCardRequire(findings, (source.match(/await execFileAsync\(/g) || []).length === 1
    && source.includes("['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', governor, '-Action', 'ObserveAdmission']")
    && source.includes("'scripts', 'windows', 'run-vr-resource-governor.ps1'"),
  'updates-only-read-only-process', 'The updater has exactly one process route: the fixed read-only resource admission observer.', path);
  forbid(findings, source, /assessStarfieldVrUpdatePromotion|(?:apply|rollback|recover)ProviderSlot|Expand-Archive|extractZip|unzip|child_process.*(?:spawn|execSync)|\.providers\[[^\]]+\]\s*=/,
    'starfield-four-card-updates-runtime-mutation', 'Discovery/staging must not extract, activate, rewrite provider pointers or acquire native qualification authority.', path);
}
function reviewFourCardUpdatesPolicy(source, path, findings) {
  fourCardJsGuards(source, path, findings, [
    ["label: 'MutaR / OpenXR', repository: 'mutars/starfield2vr',", 'updates-mutar-upstream'],
    ["label: 'Starfield2VR', repository: 'Kingmemarley/Starfield2VR',", 'updates-fourth-upstream'],
    ['export const MAX_UPDATE_ASSET_BYTES = 32 * 1024 * 1024;', 'updates-download-size-cap'],
    ['export const AUTOMATIC_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;', 'updates-daily-check'],
    ["&& release.draft === false && typeof release.prerelease === 'boolean'", 'updates-release-boolean-types'],
    ['&& (experimentalOptIn || release.prerelease === false)', 'updates-experimental-opt-in'],
    ["if (nativeAuthorityVerified !== true) blockers.push('native-qualification-authority-unproven');", 'updates-promotion-authority-predicate'],
    ['canRollback: false,', 'updates-rollback-projection-hold'],
    ['experimentalOptIn: state.experimentalOptIn === true,', 'updates-opt-in-projection-type'],
  ]);
  forbid(findings, source, /node:(?!crypto)|\b(?:fetch|spawn|execFile|writeFile|copyFile)\s*\(/,
    'starfield-four-card-updates-policy-side-effect', 'Release policy stays a pure candidate selector and projection; it executes no promotion.', path);
}

function reviewFourCardNativeTest(source, path, findings) {
  // Full fixture bytes are independently reviewed. Dynamic function loading is
  // confined to named AST extents from the exact splash, plus inert test shims.
  // The added actual-form harness may run only on a disposable hosted runner.
  for (const [literal, code] of [
    ["$env:RUNNER_ENVIRONMENT -ceq 'github-hosted'", 'ui-smoke-hosted-only'],
    ["$env:GITHUB_ACTIONS -ceq 'true'", 'ui-smoke-actions-only'],
    ['Assert-True ($artifactRoot.StartsWith($runnerTemp, [StringComparison]::OrdinalIgnoreCase))', 'ui-smoke-artifact-containment'],
    ["if ([Console]::ReadLine() -cne $env:STEPHANOS_UI_SMOKE_ADMISSION)", 'ui-smoke-pre-entry-admission'],
    ['. $env:STEPHANOS_UI_SMOKE_SPLASH', 'ui-smoke-real-entrypoint'],
    ['Assert-UiSmoke ([System.Windows.Forms.Application]::MessageLoop)', 'ui-smoke-real-event-loop'],
    ['$job.Assign($child); $assigned = $true', 'ui-smoke-owned-job'],
    ["$child.StandardInput.WriteLine($admission); $uiPipe.CloseInput()", 'ui-smoke-admitted-child'],
    ["Assert-True ($activeAfterExit -eq 0)", 'ui-smoke-zero-descendants'],
    ["$profileUnchanged = (Get-UiProfileSnapshot) -ceq $profileBefore", 'ui-smoke-profile-unchanged'],
  ]) fourCardRequire(findings, source.includes(literal), code,
    'The real UI smoke must preserve its exact hosted-only, owned-child, non-game boundary: ' + literal, path);
  fourCardRequire(findings, source.indexOf('$job.Assign($child); $assigned = $true')
    < source.indexOf('$child.StandardInput.WriteLine($admission); $uiPipe.CloseInput()'),
  'ui-smoke-ownership-before-admission', 'The child must join its disposable owned job before it may open the production splash.', path);
  for (const field of ['nativeDeviceCommissioned', 'providerQualificationProven']) {
    const claims = [...source.matchAll(new RegExp(field + '\\s*=\\s*\\$(true|false)\\b', 'g'))];
    fourCardRequire(findings, claims.length === 2 && claims.every(match => match[1] === 'false'),
      'ui-smoke-limited-truth', 'Both hosted UI receipts must deny native device commissioning and provider qualification.', path);
  }
  const child = source.match(/\$harness = @'\r?\n([\s\S]*?)\r?\n'@/);
  fourCardRequire(findings, Boolean(child) && !/\$(?:vorpxButton|mutarButton|hybridButton|starfield2VrButton)\.PerformClick|Start-ProviderRoute|Send-MonitorCommand/.test(child?.[1] || ''),
  'ui-smoke-no-provider-dispatch', 'Actual UI interaction may inspect cards and update projections but cannot launch or prepare a provider.', path);
  forbid(findings, source, /Stop-Process\s+-Name|taskkill(?:\.exe)?|Restart-Computer|shutdown\.exe/i,
    'starfield-four-card-ui-smoke-unrelated-process-kill', 'UI smoke cleanup is confined to its newly owned child job.', path);
}

export function analyzeWindowsAuthorityStarfieldVrFourCardReviewV1(input = {}) {
  if (!fourCardInertData(input) || !fourCardRecord(input, ['repository', 'prNumber', 'branch', 'sourceHead', 'baseSha', 'analysis', 'sources', 'lineageEvidence'])
    || input.repository !== FOUR_CARD_REPOSITORY || input.prNumber !== 3550 || input.branch !== FOUR_CARD_BRANCH
    || typeof input.sourceHead !== 'string' || typeof input.baseSha !== 'string'
    || !EXACT_HEAD.test(input.sourceHead) || !EXACT_HEAD.test(input.baseSha) || input.sourceHead === input.baseSha
    || !fourCardExactEscalation(input.analysis)
    || !fourCardExactLineage(input.lineageEvidence, input.sourceHead, input.baseSha)) return fourCardResult(false);

  const sources = Array.isArray(input.sources) ? input.sources : [];
  const paths = WINDOWS_AUTHORITY_STARFIELD_VR_FOUR_CARD_SOURCE_PATHS_V1;
  const findings = [];
  const proofRefs = [];
  const byPath = new Map();
  for (const source of sources) {
    if (!fourCardRecord(source, ['path']) || !paths.includes(source.path) || byPath.has(source.path)) {
      findings.push(finding('starfield-four-card-source-estate-invalid', 'Exactly the nine distinct reviewed consumer source files are required.', paths[0]));
      continue;
    }
    byPath.set(source.path, source);
  }
  if (sources.length !== paths.length) findings.push(finding('starfield-four-card-source-estate-invalid',
    'The planning probe must fetch the complete nine-file source estate before a clean review is possible.', paths[0]));
  for (const path of paths) {
    const source = byPath.get(path);
    if (!exactSource(source, FOUR_CARD_REPOSITORY, input.sourceHead, path)) {
      findings.push(finding('starfield-four-card-source-evidence-invalid', 'One bounded immutable exact-head source record is required for this path.', path));
      continue;
    }
    if (source.blobSha !== WINDOWS_AUTHORITY_STARFIELD_VR_FOUR_CARD_BLOBS_V1[path]) findings.push(finding(
      'starfield-four-card-source-not-independently-reviewed', 'This source differs from the independently reviewed complete consumer profile.', path));
    // Inspect valid bytes even when their pin changed. Hostile regressions must
    // show both the new-source refusal and the concrete invariant they violate.
    if (path.endsWith('Test-StarfieldMonitorSplash.ps1')) reviewFourCardNativeTest(source.content, path, findings);
    else if (path.endsWith('install-starfield-vr-desktop-shortcut.ps1')) reviewFourCardShortcut(source.content, path, findings);
    else if (path.endsWith('launch-starfield-vr-with-splash.ps1')) reviewFourCardSplash(source.content, path, findings);
    else if (path.endsWith('launch-starfield-vr.ps1')) reviewLauncher(source.content, path, findings, true);
    else if (path.endsWith('starfield-vr-launch-decision.mjs')) reviewFourCardDecision(source.content, path, findings);
    else if (path.endsWith('starfieldVrLaunchPolicy.mjs')) reviewFourCardLaunchPolicy(source.content, path, findings);
    else if (path.endsWith('starfield-vr-provider-slot.mjs')) reviewFourCardProviderSlot(source.content, path, findings);
    else if (path.endsWith('starfield-vr-updates.mjs')) reviewFourCardUpdatesAdapter(source.content, path, findings);
    else if (path.endsWith('starfieldVrUpdatesV1.mjs')) reviewFourCardUpdatesPolicy(source.content, path, findings);
    proofRefs.push('proofs/windows-authority-starfield-vr-four-card/' + path + '@' + input.sourceHead + '#' + source.blobSha + ':' + source.size);
  }
  return fourCardResult(true, findings, proofRefs);
}


// Exact source-review coverage for the original paired monitor owner. This is
// an extension of the existing Starfield specialist, not reviewer enrollment,
// game admission, an OpenXR image-transfer proof or a performance result.
export const WINDOWS_AUTHORITY_STARFIELD_PAIRED_PATHS_V1 = Object.freeze([
  "scripts/windows/launch-starfield-vr-with-splash.ps1",
  "scripts/windows/starfield-native-monitor/README.md",
  "scripts/windows/starfield-native-monitor/monitor_session_custody.py",
  "scripts/windows/starfield-native-monitor/paired_session_adapter.py",
  "scripts/windows/starfield-native-monitor/run_native_eye_output_monitor.py",
  "scripts/windows/starfield-native-monitor/splash_monitor_bridge.py",
  "scripts/windows/starfield-native-monitor/test_monitor_session_custody.py",
  "scripts/windows/starfield-native-monitor/test_paired_session_adapter.py",
  "scripts/windows/starfield-native-monitor/test_splash_monitor_bridge.py"
]);
export const WINDOWS_AUTHORITY_STARFIELD_PAIRED_SOURCE_PATHS_V1 = Object.freeze([
  "scripts/windows/launch-starfield-vr-with-splash.ps1",
  "scripts/windows/starfield-native-monitor/README.md",
  "scripts/windows/starfield-native-monitor/monitor_session_custody.py",
  "scripts/windows/starfield-native-monitor/paired_session_adapter.py",
  "scripts/windows/starfield-native-monitor/run_native_eye_output_monitor.py",
  "scripts/windows/starfield-native-monitor/splash_monitor_bridge.py",
  "scripts/windows/starfield-native-monitor/test_monitor_session_custody.py",
  "scripts/windows/starfield-native-monitor/test_paired_session_adapter.py",
  "scripts/windows/starfield-native-monitor/test_splash_monitor_bridge.py",
  "scripts/windows/starfield-native-monitor/start_native_eye_output_session.py",
  "scripts/windows/starfield-native-monitor/analyze_native_eye_output_session.py",
  "VR-Research-Lab/native/starfield-paired-observer-v1/reconstruct_paired_loader.py",
  "scripts/windows/starfield-native-monitor/analyze_paired_source_session.py"
]);
export const WINDOWS_AUTHORITY_STARFIELD_PAIRED_BLOBS_V1 = Object.freeze({
  "scripts/windows/launch-starfield-vr-with-splash.ps1": "e0b371bb9c7a2546171836be24752060fdecf8ad",
  "scripts/windows/starfield-native-monitor/README.md": "5f76e629f3d7fa24770d5b379059d877ac603776",
  "scripts/windows/starfield-native-monitor/monitor_session_custody.py": "0b2b6674eca9590dd0d33a73b67c6f6fdfc8ae8e",
  "scripts/windows/starfield-native-monitor/paired_session_adapter.py": "41b74b64c3b749e04c703c990d25110dcc5d929a",
  "scripts/windows/starfield-native-monitor/run_native_eye_output_monitor.py": "0632f60f563624f1ba79b69b37f9d88d85f08576",
  "scripts/windows/starfield-native-monitor/splash_monitor_bridge.py": "d4e3ef99c8bceac2c920ac348995d49a39d5f857",
  "scripts/windows/starfield-native-monitor/test_monitor_session_custody.py": "2e718883e07dd237503236089eb8aea521836473",
  "scripts/windows/starfield-native-monitor/test_paired_session_adapter.py": "2bfe5055d50a40d15dd780d150e6632b840c36d9",
  "scripts/windows/starfield-native-monitor/test_splash_monitor_bridge.py": "8a196edd9669dc2d85cb216fb1198456d7d8b372",
  "scripts/windows/starfield-native-monitor/start_native_eye_output_session.py": "12b2ed9066ad555f0e64b42d570bd40c7ceb57c2",
  "scripts/windows/starfield-native-monitor/analyze_native_eye_output_session.py": "7ee0c52dea2c660a758620f56fee6a4966792f50",
  "VR-Research-Lab/native/starfield-paired-observer-v1/reconstruct_paired_loader.py": "b3a7d4c2bd7bb18a379ae2746a4c129f1d6a60a4",
  "scripts/windows/starfield-native-monitor/analyze_paired_source_session.py": "dc7619d5091e032335750b60eb8be96a73b77c58"
});

// Exact reviewed PR3612 source coverage; no native recovery or runtime authority.
export const WINDOWS_AUTHORITY_STARFIELD_PRELAUNCH_PATHS_V1 = Object.freeze([
  "scripts/windows/Test-StarfieldMonitorSplash.ps1",
  "scripts/windows/launch-starfield-vr-with-splash.ps1",
  "scripts/windows/starfield-native-monitor/README.md",
  "scripts/windows/starfield-native-monitor/monitor_session_custody.py",
  "scripts/windows/starfield-native-monitor/paired_session_adapter.py",
  "scripts/windows/starfield-native-monitor/run_native_eye_output_monitor.py",
  "scripts/windows/starfield-native-monitor/splash_monitor_bridge.py",
  "scripts/windows/starfield-native-monitor/test_paired_session_adapter.py",
  "scripts/windows/starfield-native-monitor/test_prelaunch_cleanup_invocation.py",
  "scripts/windows/starfield-native-monitor/test_prelaunch_ownership.py",
  "scripts/windows/starfield-native-monitor/test_prelaunch_reconciliation.py",
  "scripts/windows/starfield-native-monitor/test_windows_cleanup_ack.py"
]);
export const WINDOWS_AUTHORITY_STARFIELD_PRELAUNCH_SOURCE_PATHS_V1 = Object.freeze([
  "VR-Research-Lab/native/starfield-paired-observer-v1/reconstruct_paired_loader.py",
  "scripts/windows/Test-StarfieldMonitorSplash.ps1",
  "scripts/windows/launch-starfield-vr-with-splash.ps1",
  "scripts/windows/starfield-native-monitor/README.md",
  "scripts/windows/starfield-native-monitor/analyze_native_eye_output_session.py",
  "scripts/windows/starfield-native-monitor/analyze_paired_source_session.py",
  "scripts/windows/starfield-native-monitor/monitor_session_custody.py",
  "scripts/windows/starfield-native-monitor/paired_session_adapter.py",
  "scripts/windows/starfield-native-monitor/run_native_eye_output_monitor.py",
  "scripts/windows/starfield-native-monitor/splash_monitor_bridge.py",
  "scripts/windows/starfield-native-monitor/start_native_eye_output_session.py",
  "scripts/windows/starfield-native-monitor/test_monitor_session_custody.py",
  "scripts/windows/starfield-native-monitor/test_paired_session_adapter.py",
  "scripts/windows/starfield-native-monitor/test_prelaunch_cleanup_invocation.py",
  "scripts/windows/starfield-native-monitor/test_prelaunch_ownership.py",
  "scripts/windows/starfield-native-monitor/test_prelaunch_reconciliation.py",
  "scripts/windows/starfield-native-monitor/test_splash_monitor_bridge.py",
  "scripts/windows/starfield-native-monitor/test_windows_cleanup_ack.py"
]);
export const WINDOWS_AUTHORITY_STARFIELD_PRELAUNCH_BLOBS_V1 = Object.freeze({
  "VR-Research-Lab/native/starfield-paired-observer-v1/reconstruct_paired_loader.py": "b3a7d4c2bd7bb18a379ae2746a4c129f1d6a60a4",
  "scripts/windows/Test-StarfieldMonitorSplash.ps1": "18e5b77bdf0aacfe63d1af05dcae8d8ba5cc419d",
  "scripts/windows/launch-starfield-vr-with-splash.ps1": "69cf1f8f07dc29ccb97d8cc67e71f195e4cd1f98",
  "scripts/windows/starfield-native-monitor/README.md": "15de720d5e61d35d7a49d42f4f5dc76724a5190b",
  "scripts/windows/starfield-native-monitor/analyze_native_eye_output_session.py": "7ee0c52dea2c660a758620f56fee6a4966792f50",
  "scripts/windows/starfield-native-monitor/analyze_paired_source_session.py": "dc7619d5091e032335750b60eb8be96a73b77c58",
  "scripts/windows/starfield-native-monitor/monitor_session_custody.py": "caa6304d1c8f104c98754f3ef7eb11468cc05e03",
  "scripts/windows/starfield-native-monitor/paired_session_adapter.py": "acb355a5a0e75d62748d5e4c549bdb211638b054",
  "scripts/windows/starfield-native-monitor/run_native_eye_output_monitor.py": "b4e44aa91b57cc41912a8a2816e3f40d3bbf7b91",
  "scripts/windows/starfield-native-monitor/splash_monitor_bridge.py": "e207b9ad8fd0aa8e414e28e845f94e55dce1f7f8",
  "scripts/windows/starfield-native-monitor/start_native_eye_output_session.py": "12b2ed9066ad555f0e64b42d570bd40c7ceb57c2",
  "scripts/windows/starfield-native-monitor/test_monitor_session_custody.py": "2e718883e07dd237503236089eb8aea521836473",
  "scripts/windows/starfield-native-monitor/test_paired_session_adapter.py": "01e3bf8aea08e8b8cce1d8e298744b24b90a13fd",
  "scripts/windows/starfield-native-monitor/test_prelaunch_cleanup_invocation.py": "22c019fd3c24ec38b711a7254002f9e27d2e7a6f",
  "scripts/windows/starfield-native-monitor/test_prelaunch_ownership.py": "cedf791dd90061cd0c478fda5b799b7aa773e24d",
  "scripts/windows/starfield-native-monitor/test_prelaunch_reconciliation.py": "c524006b9ffb294922ca354e0b89d27abe710f96",
  "scripts/windows/starfield-native-monitor/test_splash_monitor_bridge.py": "8a196edd9669dc2d85cb216fb1198456d7d8b372",
  "scripts/windows/starfield-native-monitor/test_windows_cleanup_ack.py": "79093a3f82e2f24f5cdedbb635626f0e3c8b93a1"
});

// Source-only support profile; enrollment, host admission and native qualification remain separate.
export const WINDOWS_AUTHORITY_STARFIELD_RECOVERY_SUPPORT_PATHS_V1 = Object.freeze([
  "scripts/windows/starfield-native-monitor/recovery_support/.gitattributes",
  "scripts/windows/starfield-native-monitor/recovery_support/DELEGATION-ISSUER-CONTRACT.txt",
  "scripts/windows/starfield-native-monitor/recovery_support/PASSIVE-RECOVERY-V2-CONTRACT.txt",
  "scripts/windows/starfield-native-monitor/recovery_support/README.md",
  "scripts/windows/starfield-native-monitor/recovery_support/prelaunch_delegation_policy.py",
  "scripts/windows/starfield-native-monitor/recovery_support/prelaunch_process_arguments.py",
  "scripts/windows/starfield-native-monitor/recovery_support/prelaunch_recovery_v2.py",
  "scripts/windows/starfield-native-monitor/recovery_support/test_passive_reconciliation_composition.py",
  "scripts/windows/starfield-native-monitor/recovery_support/test_prelaunch_delegation_policy.py",
  "scripts/windows/starfield-native-monitor/recovery_support/test_prelaunch_recovery_v2.py",
  "scripts/windows/starfield-native-monitor/recovery_support/test_windows_command_observation_model.py",
  "scripts/windows/starfield-native-monitor/recovery_support/test_windows_controller_handles_model.py",
  "scripts/windows/starfield-native-monitor/recovery_support/test_windows_prelaunch_debugger_model.py",
  "scripts/windows/starfield-native-monitor/recovery_support/test_windows_process_census_model.py",
  "scripts/windows/starfield-native-monitor/recovery_support/windows_command_observation.py",
  "scripts/windows/starfield-native-monitor/recovery_support/windows_controller_handles.py",
  "scripts/windows/starfield-native-monitor/recovery_support/windows_os_image_pins.py",
  "scripts/windows/starfield-native-monitor/recovery_support/windows_prelaunch_debugger.py",
  "scripts/windows/starfield-native-monitor/recovery_support/windows_process_census.py",
  "scripts/windows/starfield-native-monitor/recovery_support/windows_retained_inputs.py",
  "scripts/windows/starfield-native-monitor/recovery_support/windows_retained_processes.py"
]);
export const WINDOWS_AUTHORITY_STARFIELD_RECOVERY_SUPPORT_SOURCE_PATHS_V1 = Object.freeze([
  "VR-Research-Lab/native/starfield-paired-observer-v1/reconstruct_paired_loader.py",
  "scripts/windows/Test-StarfieldMonitorSplash.ps1",
  "scripts/windows/launch-starfield-vr-with-splash.ps1",
  "scripts/windows/starfield-native-monitor/README.md",
  "scripts/windows/starfield-native-monitor/analyze_native_eye_output_session.py",
  "scripts/windows/starfield-native-monitor/analyze_paired_source_session.py",
  "scripts/windows/starfield-native-monitor/monitor_session_custody.py",
  "scripts/windows/starfield-native-monitor/paired_session_adapter.py",
  "scripts/windows/starfield-native-monitor/recovery_support/.gitattributes",
  "scripts/windows/starfield-native-monitor/recovery_support/DELEGATION-ISSUER-CONTRACT.txt",
  "scripts/windows/starfield-native-monitor/recovery_support/PASSIVE-RECOVERY-V2-CONTRACT.txt",
  "scripts/windows/starfield-native-monitor/recovery_support/README.md",
  "scripts/windows/starfield-native-monitor/recovery_support/prelaunch_delegation_policy.py",
  "scripts/windows/starfield-native-monitor/recovery_support/prelaunch_process_arguments.py",
  "scripts/windows/starfield-native-monitor/recovery_support/prelaunch_recovery_v2.py",
  "scripts/windows/starfield-native-monitor/recovery_support/test_passive_reconciliation_composition.py",
  "scripts/windows/starfield-native-monitor/recovery_support/test_prelaunch_delegation_policy.py",
  "scripts/windows/starfield-native-monitor/recovery_support/test_prelaunch_recovery_v2.py",
  "scripts/windows/starfield-native-monitor/recovery_support/test_windows_command_observation_model.py",
  "scripts/windows/starfield-native-monitor/recovery_support/test_windows_controller_handles_model.py",
  "scripts/windows/starfield-native-monitor/recovery_support/test_windows_prelaunch_debugger_model.py",
  "scripts/windows/starfield-native-monitor/recovery_support/test_windows_process_census_model.py",
  "scripts/windows/starfield-native-monitor/recovery_support/windows_command_observation.py",
  "scripts/windows/starfield-native-monitor/recovery_support/windows_controller_handles.py",
  "scripts/windows/starfield-native-monitor/recovery_support/windows_os_image_pins.py",
  "scripts/windows/starfield-native-monitor/recovery_support/windows_prelaunch_debugger.py",
  "scripts/windows/starfield-native-monitor/recovery_support/windows_process_census.py",
  "scripts/windows/starfield-native-monitor/recovery_support/windows_retained_inputs.py",
  "scripts/windows/starfield-native-monitor/recovery_support/windows_retained_processes.py",
  "scripts/windows/starfield-native-monitor/run_native_eye_output_monitor.py",
  "scripts/windows/starfield-native-monitor/splash_monitor_bridge.py",
  "scripts/windows/starfield-native-monitor/start_native_eye_output_session.py",
  "scripts/windows/starfield-native-monitor/test_monitor_session_custody.py",
  "scripts/windows/starfield-native-monitor/test_paired_session_adapter.py",
  "scripts/windows/starfield-native-monitor/test_prelaunch_cleanup_invocation.py",
  "scripts/windows/starfield-native-monitor/test_prelaunch_ownership.py",
  "scripts/windows/starfield-native-monitor/test_prelaunch_reconciliation.py",
  "scripts/windows/starfield-native-monitor/test_splash_monitor_bridge.py",
  "scripts/windows/starfield-native-monitor/test_windows_cleanup_ack.py"
]);
export const WINDOWS_AUTHORITY_STARFIELD_RECOVERY_SUPPORT_BLOBS_V1 = Object.freeze({
  "VR-Research-Lab/native/starfield-paired-observer-v1/reconstruct_paired_loader.py": "b3a7d4c2bd7bb18a379ae2746a4c129f1d6a60a4",
  "scripts/windows/Test-StarfieldMonitorSplash.ps1": "18e5b77bdf0aacfe63d1af05dcae8d8ba5cc419d",
  "scripts/windows/launch-starfield-vr-with-splash.ps1": "69cf1f8f07dc29ccb97d8cc67e71f195e4cd1f98",
  "scripts/windows/starfield-native-monitor/README.md": "15de720d5e61d35d7a49d42f4f5dc76724a5190b",
  "scripts/windows/starfield-native-monitor/analyze_native_eye_output_session.py": "7ee0c52dea2c660a758620f56fee6a4966792f50",
  "scripts/windows/starfield-native-monitor/analyze_paired_source_session.py": "dc7619d5091e032335750b60eb8be96a73b77c58",
  "scripts/windows/starfield-native-monitor/monitor_session_custody.py": "caa6304d1c8f104c98754f3ef7eb11468cc05e03",
  "scripts/windows/starfield-native-monitor/paired_session_adapter.py": "acb355a5a0e75d62748d5e4c549bdb211638b054",
  "scripts/windows/starfield-native-monitor/recovery_support/.gitattributes": "36ecbd0b0650335b58c2efc8667410f6b3e9785c",
  "scripts/windows/starfield-native-monitor/recovery_support/DELEGATION-ISSUER-CONTRACT.txt": "d2ae2137909eb2d2c66e54b23610e6cec5c01f72",
  "scripts/windows/starfield-native-monitor/recovery_support/PASSIVE-RECOVERY-V2-CONTRACT.txt": "a522fc8553fcedc06692a1a033cb832fe41405c6",
  "scripts/windows/starfield-native-monitor/recovery_support/README.md": "9aaa4d954a251298bde7fbc05a86d96a88543349",
  "scripts/windows/starfield-native-monitor/recovery_support/prelaunch_delegation_policy.py": "0c4a4ecc694047bf33c984c1f5f409dd4aea95f7",
  "scripts/windows/starfield-native-monitor/recovery_support/prelaunch_process_arguments.py": "8c13cff475203d13196139b4dd5f8194056eefb8",
  "scripts/windows/starfield-native-monitor/recovery_support/prelaunch_recovery_v2.py": "709ffe2fde1047317effd99366af9ba45a9c1288",
  "scripts/windows/starfield-native-monitor/recovery_support/test_passive_reconciliation_composition.py": "02f4697f16cbddec64a769cee2abb7acf04db3b0",
  "scripts/windows/starfield-native-monitor/recovery_support/test_prelaunch_delegation_policy.py": "52bd3e85b990d15df0bd8618192eb2a6cf88fdb3",
  "scripts/windows/starfield-native-monitor/recovery_support/test_prelaunch_recovery_v2.py": "0b829452574ed5d6687022eb8e4a700edc703e9d",
  "scripts/windows/starfield-native-monitor/recovery_support/test_windows_command_observation_model.py": "2db114abc69dda4217157a00bcd189af54cef7ff",
  "scripts/windows/starfield-native-monitor/recovery_support/test_windows_controller_handles_model.py": "5775475b0c94200b770269ae7d8058aed37d4e66",
  "scripts/windows/starfield-native-monitor/recovery_support/test_windows_prelaunch_debugger_model.py": "3354f3985620eae2d411363ea6d26c9360afc45d",
  "scripts/windows/starfield-native-monitor/recovery_support/test_windows_process_census_model.py": "796b3f5eaabbc234142ed73c30394c90589fdd62",
  "scripts/windows/starfield-native-monitor/recovery_support/windows_command_observation.py": "e05934589aa69dccfbbecb176825c07d84238d8f",
  "scripts/windows/starfield-native-monitor/recovery_support/windows_controller_handles.py": "1d93f350c16fd9cbacf038001f80f69889df003a",
  "scripts/windows/starfield-native-monitor/recovery_support/windows_os_image_pins.py": "ddd60ec5d0a1d0a0791d5770ecd31dc80ba8286b",
  "scripts/windows/starfield-native-monitor/recovery_support/windows_prelaunch_debugger.py": "52e6ca5faa531f74ac7500a14de6927724691e22",
  "scripts/windows/starfield-native-monitor/recovery_support/windows_process_census.py": "24fb1746d7c5320cdbadbcae7c786032b0a216d3",
  "scripts/windows/starfield-native-monitor/recovery_support/windows_retained_inputs.py": "cd426ec713724af4b905cc4936b5eaae3d1cadc7",
  "scripts/windows/starfield-native-monitor/recovery_support/windows_retained_processes.py": "a2bebde685ac2c6cce8c7cf016060ef44ae24d59",
  "scripts/windows/starfield-native-monitor/run_native_eye_output_monitor.py": "b4e44aa91b57cc41912a8a2816e3f40d3bbf7b91",
  "scripts/windows/starfield-native-monitor/splash_monitor_bridge.py": "e207b9ad8fd0aa8e414e28e845f94e55dce1f7f8",
  "scripts/windows/starfield-native-monitor/start_native_eye_output_session.py": "12b2ed9066ad555f0e64b42d570bd40c7ceb57c2",
  "scripts/windows/starfield-native-monitor/test_monitor_session_custody.py": "2e718883e07dd237503236089eb8aea521836473",
  "scripts/windows/starfield-native-monitor/test_paired_session_adapter.py": "01e3bf8aea08e8b8cce1d8e298744b24b90a13fd",
  "scripts/windows/starfield-native-monitor/test_prelaunch_cleanup_invocation.py": "22c019fd3c24ec38b711a7254002f9e27d2e7a6f",
  "scripts/windows/starfield-native-monitor/test_prelaunch_ownership.py": "cedf791dd90061cd0c478fda5b799b7aa773e24d",
  "scripts/windows/starfield-native-monitor/test_prelaunch_reconciliation.py": "c524006b9ffb294922ca354e0b89d27abe710f96",
  "scripts/windows/starfield-native-monitor/test_splash_monitor_bridge.py": "8a196edd9669dc2d85cb216fb1198456d7d8b372",
  "scripts/windows/starfield-native-monitor/test_windows_cleanup_ack.py": "79093a3f82e2f24f5cdedbb635626f0e3c8b93a1"
});

const PRELAUNCH_REVIEW_INVARIANTS = Object.freeze({
  'scripts/windows/starfield-native-monitor/monitor_session_custody.py': [
    ['invocation-waits-for-ack', 'class CleanupInvocationPending(CustodyError):'],
    ['invocation-projection-boundary', 'def cleanup_invocation_projection('],
  ],
  'scripts/windows/starfield-native-monitor/run_native_eye_output_monitor.py': [
    ['shared-reconciliation-hold', 'def prelaunch_reconciliation_held('],
    ['explicit-journal-handoff', 'host.begin_cleanup_journal_write('],
    ['explicit-journal-repin', 'host.pin_cleanup_journal_result('],
    ['retained-native-birth', 'def native_process_birth('],
  ],
  'scripts/windows/starfield-native-monitor/paired_session_adapter.py': [
    ['bounded-cleanup-ack', 'def await_cleanup_owner('],
    ['fresh-parent-check', 'identity_reader'],
  ],
  'scripts/windows/launch-starfield-vr-with-splash.ps1': [
    ['child-windows-modules', "'System32\\WindowsPowerShell\\v1.0\\Modules'"],
  ],
});

function pairedReviewResult(eligible, findings = [], proofs = [], sourcePaths = WINDOWS_AUTHORITY_STARFIELD_PAIRED_SOURCE_PATHS_V1) {
  const clean = eligible && findings.length === 0;
  return Object.freeze({schemaVersion: 'stephanos.windows-authority-specialist-review.v1', eligible, clean,
    findings: Object.freeze(findings),
    reviewedPaths: eligible ? sourcePaths : Object.freeze([]),
    proofRefs: Object.freeze(clean ? proofs : []), ...FOUR_CARD_AUTHORITY_BOUNDARY,
    playableVRProven: false, gameImageTransferProven: false, performanceMeasurementProven: false,
    prelaunchRecoveryAdmissionGranted: false, issuerEnrollmentGranted: false, exceptionalRetirementQualified: false,
    finalVerdict: !eligible ? 'WINDOWS_AUTHORITY_STARFIELD_PAIRED_NOT_ELIGIBLE'
      : clean ? 'WINDOWS_AUTHORITY_STARFIELD_PAIRED_SOURCE_CLEAN' : 'WINDOWS_AUTHORITY_STARFIELD_PAIRED_FINDINGS'});
}

function pairedExactEscalation(analysis, paths = WINDOWS_AUTHORITY_STARFIELD_PAIRED_PATHS_V1) {
  return fourCardRecord(analysis, ['schemaVersion', 'findings', 'counts', 'verdict', 'finalVerdict'])
    && analysis.schemaVersion === 'stephanos.independent-security-analysis.v1'
    && analysis.verdict === 'findings' && analysis.finalVerdict === 'INDEPENDENT_SECURITY_REVIEW_FINDINGS'
    && (!Object.hasOwn(analysis, 'clean') || analysis.clean === false)
    && fourCardRecord(analysis.counts, ['P0', 'P1', 'P2']) && Object.keys(analysis.counts).length === 3
    && analysis.counts.P0 === paths.length && analysis.counts.P1 === 0 && analysis.counts.P2 === 0
    && Array.isArray(analysis.findings) && analysis.findings.length === paths.length
    && analysis.findings.every(row => fourCardRecord(row, ['severity', 'code', 'path'])
      && row.severity === 'P0' && row.code === 'unsupported-high-risk-surface' && paths.includes(row.path))
    && new Set(analysis.findings.map(row => row.path)).size === paths.length;
}

// These invariants explain the pinned profile. Complete independently reviewed
// byte identities remain mandatory: finding these strings in altered or dead
// code cannot grant eligibility to another implementation.
const PAIRED_REVIEW_INVARIANTS = Object.freeze({
  "scripts/windows/starfield-native-monitor/monitor_session_custody.py": [
    [
      "attempt-bound",
      "MAX_REPEAT_ATTEMPTS = 32\n"
    ],
    [
      "orphan-hold",
      "MONITOR_ATTEMPT_SEQUENCE_AMBIGUOUS"
    ],
    [
      "history-hold",
      "MONITOR_ATTEMPT_HISTORY_LIMIT"
    ],
    [
      "closed-attempt-id",
      "ATTEMPT_NAME.fullmatch(attempt)"
    ]
  ],
  "scripts/windows/starfield-native-monitor/paired_session_adapter.py": [
    [
      "common-lock",
      "self.lock = core.RUN_DIRECTORY / \"operator.lock\""
    ],
    [
      "runtime-admission-separate",
      "record.get(\"runtimeAdmissionGranted\") is not False"
    ],
    [
      "create-only-reservation",
      "self.write_uncertain = True\n                core.plain_path(self.directory.parent).mkdir(exist_ok=True)\n                core.plain_path(self.directory).mkdir()"
    ],
    [
      "immutable-terminal",
      "raise core.Blocked(\"Completed attempt records are immutable.\")"
    ],
    [
      "predecessor-recheck",
      "raise core.Blocked(\"The terminal predecessor changed before attempt reservation.\")"
    ],
    [
      "no-recovery-replay",
      "raise core.Blocked(\"A recovery owner cannot launch, confirm, capture or select another profile.\")"
    ],
    [
      "new-package-only",
      "core.plain_path(directory).mkdir()  # create-only; no repair or replacement"
    ]
  ],
  "scripts/windows/starfield-native-monitor/splash_monitor_bridge.py": [
    [
      "closed-ui-commands",
      "COMMANDS = {\"prepare\", \"confirm\", \"finish\", \"cancel\", \"close\"}"
    ],
    [
      "fresh-save-confirmation",
      "raise ProtocolError(\"The save confirmation is stale or belongs to another game.\")"
    ]
  ],
  "scripts/windows/starfield-native-monitor/run_native_eye_output_monitor.py": [
    [
      "closed-internal-actions",
      "INTERNAL_ACTIONS = {\"modules\", \"stock\", \"scene\", \"load\"}"
    ],
    [
      "historical-hash-not-authority",
      "# Historical validation only; these hashes do not authorize a current child."
    ]
  ],
  "scripts/windows/launch-starfield-vr-with-splash.ps1": [
    [
      "real-save-action",
      "$hybridButton.Text = 'My save is loaded'"
    ],
    [
      "headset-truth",
      "$hybridHeadsetLabel.Text = 'HEADSET PLAYTEST NOT READY'"
    ]
  ]
});

export function analyzeWindowsAuthorityStarfieldPairedReviewV1(input = {}) {
  // Validate inert data before reading the selector. Only these three fixed
  // independent-review profiles exist; no caller-supplied policy or hashes.
  if (!fourCardInertData(input) || !fourCardRecord(input,
    ['repository', 'prNumber', 'branch', 'sourceHead', 'baseSha', 'analysis', 'sources', 'lineageEvidence']))
    return pairedReviewResult(false);
  const support = input.prNumber === 3616;
  const prelaunch = support || input.prNumber === 3612;
  const expectedPr = support ? 3616 : prelaunch ? 3612 : 3607;
  const expectedBranch = support ? 'codex/starfield-prelaunch-recovery-support-v1'
    : prelaunch ? 'codex/starfield-prelaunch-custody-fix' : 'codex/starfield-virtual-game-test';
  const changedPaths = support ? WINDOWS_AUTHORITY_STARFIELD_RECOVERY_SUPPORT_PATHS_V1
    : prelaunch ? WINDOWS_AUTHORITY_STARFIELD_PRELAUNCH_PATHS_V1 : WINDOWS_AUTHORITY_STARFIELD_PAIRED_PATHS_V1;
  const paths = support ? WINDOWS_AUTHORITY_STARFIELD_RECOVERY_SUPPORT_SOURCE_PATHS_V1
    : prelaunch ? WINDOWS_AUTHORITY_STARFIELD_PRELAUNCH_SOURCE_PATHS_V1 : WINDOWS_AUTHORITY_STARFIELD_PAIRED_SOURCE_PATHS_V1;
  const blobs = support ? WINDOWS_AUTHORITY_STARFIELD_RECOVERY_SUPPORT_BLOBS_V1
    : prelaunch ? WINDOWS_AUTHORITY_STARFIELD_PRELAUNCH_BLOBS_V1 : WINDOWS_AUTHORITY_STARFIELD_PAIRED_BLOBS_V1;
  if (input.repository !== FOUR_CARD_REPOSITORY || input.prNumber !== expectedPr
    || input.branch !== expectedBranch
    || typeof input.sourceHead !== 'string' || !EXACT_HEAD.test(input.sourceHead)
    || typeof input.baseSha !== 'string' || !EXACT_HEAD.test(input.baseSha) || input.sourceHead === input.baseSha
    || !pairedExactEscalation(input.analysis, changedPaths)
    || !fourCardExactLineage(input.lineageEvidence, input.sourceHead, input.baseSha)) return pairedReviewResult(false);
  const findings = [], proofs = [], byPath = new Map();
  const reject = (code, summary, path = paths[0]) => findings.push(finding('starfield-paired-' + code, summary, path));
  if (!Array.isArray(input.sources) || input.sources.length !== paths.length)
    reject('source-estate-invalid', 'The complete independently reviewed monitor and fixed helper estate is required.');
  for (const row of Array.isArray(input.sources) ? input.sources : []) {
    if (!fourCardRecord(row, ['path']) || !paths.includes(row.path) || byPath.has(row.path)) {
      reject('source-estate-invalid', 'Missing, duplicate and unrelated source records are not admitted.'); continue;
    }
    byPath.set(row.path, row);
  }
  for (const path of paths) {
    const row = byPath.get(path);
    if (!exactSource(row, FOUR_CARD_REPOSITORY, input.sourceHead, path)) {
      reject('source-evidence-invalid', 'One exact-head, bounded, content-authenticated source record is required.', path); continue;
    }
    if (row.blobSha !== blobs[path])
      reject('source-not-independently-reviewed', 'The complete source differs from the independently reviewed paired-monitor profile.', path);
    for (const [code, snippet] of [...(PAIRED_REVIEW_INVARIANTS[path] || []),
      ...(prelaunch ? PRELAUNCH_REVIEW_INVARIANTS[path] || [] : [])]) {
      if (!row.content.includes(snippet)) reject(code, 'The reviewed paired-monitor invariant is absent: ' + code, path);
    }
    proofs.push('proofs/windows-authority-starfield-paired/' + path + '@' + input.sourceHead + '#' + row.blobSha + ':' + row.size);
  }
  // Bind the actual Python import chain and splash loader to the same complete
  // source records; a historical validation hash cannot authorize current code.
  for (const [owner, dependency, prefix, suffix] of [
  [
    "scripts/windows/starfield-native-monitor/run_native_eye_output_monitor.py",
    "scripts/windows/starfield-native-monitor/monitor_session_custody.py",
    "CUSTODY_SHA256 = \"",
    "\""
  ],
  [
    "scripts/windows/starfield-native-monitor/run_native_eye_output_monitor.py",
    "scripts/windows/starfield-native-monitor/paired_session_adapter.py",
    "PAIRED_ADAPTER_SHA256 = \"",
    "\""
  ],
  [
    "scripts/windows/starfield-native-monitor/run_native_eye_output_monitor.py",
    "scripts/windows/starfield-native-monitor/start_native_eye_output_session.py",
    "HELPER_SHA256 = \"",
    "\""
  ],
  [
    "scripts/windows/starfield-native-monitor/run_native_eye_output_monitor.py",
    "scripts/windows/starfield-native-monitor/analyze_native_eye_output_session.py",
    "ANALYZER_SHA256 = \"",
    "\""
  ],
  [
    "scripts/windows/starfield-native-monitor/splash_monitor_bridge.py",
    "scripts/windows/starfield-native-monitor/run_native_eye_output_monitor.py",
    "CORE_SHA256 = \"",
    "\""
  ],
  [
    "scripts/windows/starfield-native-monitor/splash_monitor_bridge.py",
    "scripts/windows/starfield-native-monitor/monitor_session_custody.py",
    "CUSTODY_SHA256 = \"",
    "\""
  ],
  [
    "scripts/windows/starfield-native-monitor/paired_session_adapter.py",
    "VR-Research-Lab/native/starfield-paired-observer-v1/reconstruct_paired_loader.py",
    "RECONSTRUCTOR_SHA256 = \"",
    "\""
  ],
  [
    "scripts/windows/starfield-native-monitor/paired_session_adapter.py",
    "scripts/windows/starfield-native-monitor/analyze_paired_source_session.py",
    "ANALYZER_SHA256 = \"",
    "\""
  ]
]) {
    const consumer = byPath.get(owner), dependencyRow = byPath.get(dependency);
    if (typeof consumer?.content === 'string' && typeof dependencyRow?.content === 'string') {
      const expected = prefix + createHash('sha256').update(dependencyRow.content).digest('hex') + suffix;
      if (!consumer.content.includes(expected)) reject('source-pin-chain-invalid', 'The current consumer must authenticate this exact helper.', owner);
    }
  }
  return pairedReviewResult(true, findings, proofs, paths);
}
