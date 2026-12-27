import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const packageJson = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
const startBackendPs1 = readFileSync(new URL('../windows/start-stephanos-backend.ps1', import.meta.url), 'utf8');

test('battle bridge backend script points to backend server entry', () => {
  assert.equal(packageJson.scripts['stephanos:backend'], 'node stephanos-server/backend-bootstrap.mjs');
});

test('windows backend starter binds the exact-head bootstrap to fixed Node process creation', () => {
  assert.match(startBackendPs1, /Get-ExactHeadBackendBootstrapBase64/);
  assert.match(startBackendPs1, /STEPHANOS_BACKEND_BOOTSTRAP_BASE64/);
  assert.match(startBackendPs1, /--input-type=module', '--eval'/);
  assert.match(startBackendPs1, /Start-Process -FilePath \$canonicalNode/);
  assert.doesNotMatch(startBackendPs1, /Start-Process -FilePath \$canonicalNpm/);
  assert.doesNotMatch(startBackendPs1, /stephanos:serve/);
});

test('backend source assessment keeps policy and its own executable changes blocking', { skip: process.platform !== 'win32' }, () => {
  const sourcePathBase64 = Buffer.from(fileURLToPath(new URL('../windows/start-stephanos-backend.ps1', import.meta.url))).toString('base64');
  const proof = spawnSync('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe', [
    '-NoLogo', '-NoProfile', '-NonInteractive', '-Command', `
      $ErrorActionPreference = 'Stop'
      $sourcePath = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${sourcePathBase64}'))
      $parseTokens = $null; $parseErrors = $null
      $sourceAst = [Management.Automation.Language.Parser]::ParseFile($sourcePath, [ref]$parseTokens, [ref]$parseErrors)
      if ($parseErrors.Count) { throw 'Backend source must parse before assessment' }
      foreach ($functionName in @('Test-RuntimeUiDistStatus', 'Get-TrackedWorktreeAssessment')) {
        $functionAst = $sourceAst.Find({ param($entry) $entry -is [Management.Automation.Language.FunctionDefinitionAst] -and $entry.Name -eq $functionName }, $false)
        if (-not $functionAst) { throw 'Required backend assessment function missing' }
        . ([ScriptBlock]::Create($functionAst.Extent.Text))
      }
      foreach ($variableName in @('runtimeMemoryPath', 'runtimeDistPrefix')) {
        $assignmentAst = $sourceAst.Find({ param($entry) $entry -is [Management.Automation.Language.AssignmentStatementAst] -and $entry.Left -is [Management.Automation.Language.VariableExpressionAst] -and $entry.Left.VariablePath.UserPath -eq $variableName }, $false)
        if (-not $assignmentAst) { throw 'Required backend runtime path missing' }
        . ([ScriptBlock]::Create($assignmentAst.Extent.Text))
      }
      $cases = @(
        ' M .gitignore',
        'M  .gitignore',
        ' M scripts/windows/start-stephanos-backend.ps1',
        'M  scripts/windows/start-stephanos-backend.ps1',
        ' M stephanos-server/data/memory/other.json',
        'M  stephanos-server/data/memory/durable-memory.json',
        'R  old.ps1 -> scripts/windows/start-stephanos-backend.ps1'
      )
      $results = @($cases | ForEach-Object {
        $assessment = Get-TrackedWorktreeAssessment -StatusLines @($_)
        [PSCustomObject]@{ line = $_; sourceDirt = @($assessment.SourceDirt); memory = $assessment.RuntimeMemoryDirty; dist = $assessment.RuntimeDistDirty }
      })
      $allowed = Get-TrackedWorktreeAssessment -StatusLines @(' M stephanos-server/data/memory/durable-memory.json', ' D apps/stephanos/dist/assets/old.js')
      [PSCustomObject]@{ blocked = $results; allowed = $allowed } | ConvertTo-Json -Depth 5 -Compress
    `,
  ], { encoding: 'utf8', windowsHide: true, timeout: 30000 });
  assert.equal(proof.status, 0, proof.stderr || proof.stdout || String(proof.error || 'PowerShell proof failed'));
  const result = JSON.parse(proof.stdout);
  assert.equal(result.blocked.length, 7);
  for (const entry of result.blocked) {
    assert.deepEqual(entry.sourceDirt, [entry.line], entry.line);
    assert.equal(entry.memory, false, entry.line);
    assert.equal(entry.dist, false, entry.line);
  }
  assert.deepEqual(result.allowed.SourceDirt, []);
  assert.equal(result.allowed.RuntimeMemoryDirty, true);
  assert.equal(result.allowed.RuntimeDistDirty, true);
});

test('ordinary backend start refuses a stale canonical response before adapter ensure and again before launching', () => {
  const beforeAdapter = startBackendPs1.indexOf("if ((Get-BackendHealthState -Url $healthUrl -ExpectedSourceHead $headSha) -eq 'STALE_CANONICAL_RESPONSE')");
  const ensure = startBackendPs1.indexOf("Assert-ExpectedHeadImmediatelyBeforeMutation -Mutation 'OpenClaw readonly adapter ensure'");
  const afterAdapter = startBackendPs1.indexOf("if ($backendHealthState -eq 'STALE_CANONICAL_RESPONSE')");
  const launch = startBackendPs1.indexOf("Assert-ExpectedHeadImmediatelyBeforeMutation -Mutation 'backend process start'");
  assert.ok(beforeAdapter >= 0 && beforeAdapter < ensure && ensure < afterAdapter && afterAdapter < launch);
  assert.match(startBackendPs1.slice(beforeAdapter, ensure), /BLOCKED_BACKEND_STALE_RESPONSE:[^\n]+\n    exit 1/);
  assert.match(startBackendPs1.slice(afterAdapter, launch), /BLOCKED_BACKEND_STALE_RESPONSE:[^\n]+\n    exit 1/);
  assert.match(startBackendPs1.slice(afterAdapter, launch), /if \(\$backendHealthState -eq 'CURRENT'\) \{\s*Get-VerifiedBackendListener/);
  assert.match(startBackendPs1, /function Test-BackendHealth[\s\S]*return \(Get-BackendHealthState[^)]+\) -eq 'CURRENT'/);
  assert.doesNotMatch(startBackendPs1, /Stop-Process|taskkill|wmic\s+process/i);
});

test('backend health classification separates exact, stale, and unproven responses on Windows', { skip: process.platform !== 'win32' }, () => {
  const sourcePathBase64 = Buffer.from(fileURLToPath(new URL('../windows/start-stephanos-backend.ps1', import.meta.url))).toString('base64');
  const proof = spawnSync('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe', [
    '-NoLogo', '-NoProfile', '-NonInteractive', '-Command', [
      "$ErrorActionPreference = 'Stop'",
      "$sourcePath = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('" + sourcePathBase64 + "'))",
      "$tokens = $null; $errors = $null",
      "$ast = [Management.Automation.Language.Parser]::ParseFile($sourcePath, [ref]$tokens, [ref]$errors)",
      "if ($errors.Count) { throw 'Backend source parse failed' }",
      "foreach ($functionName in @('Get-BackendHealthResponseState', 'Get-BackendHealthState', 'Test-BackendHealth')) {",
      "  $functionAst = $ast.Find({ param($entry) $entry -is [Management.Automation.Language.FunctionDefinitionAst] -and $entry.Name -eq $functionName }, $false)",
      "  if (-not $functionAst) { throw 'Required health function missing' }",
      "  . ([ScriptBlock]::Create($functionAst.Extent.Text))",
      "}",
      "$head = 'a' * 40; $stale = 'b' * 40",
      "$cases = @(",
      "  @{ name = 'exact'; status = 200; schema = 'stephanos.backend-health.v1'; runtime = 'stephanos-battle-bridge-backend'; observed = $head },",
      "  @{ name = 'stale'; status = 200; schema = 'stephanos.backend-health.v1'; runtime = 'stephanos-battle-bridge-backend'; observed = $stale },",
      "  @{ name = 'uppercase-stale'; status = 200; schema = 'stephanos.backend-health.v1'; runtime = 'stephanos-battle-bridge-backend'; observed = $stale.ToUpperInvariant() },",
      "  @{ name = 'foreign'; status = 200; schema = 'stephanos.backend-health.v1'; runtime = 'foreign'; observed = $stale },",
      "  @{ name = 'wrong-schema'; status = 200; schema = 'foreign'; runtime = 'stephanos-battle-bridge-backend'; observed = $stale },",
      "  @{ name = 'unhealthy-http'; status = 503; schema = 'stephanos.backend-health.v1'; runtime = 'stephanos-battle-bridge-backend'; observed = $head },",
      "  @{ name = 'malformed-head'; status = 200; schema = 'stephanos.backend-health.v1'; runtime = 'stephanos-battle-bridge-backend'; observed = 'bad' }",
      ")",
      "function Invoke-WebRequest { param($Uri, [switch]$UseBasicParsing, $TimeoutSec, $MaximumRedirection) if ($script:unavailable) { throw 'fixture unavailable' }; return $script:fixture }",
      "$results = @($cases | ForEach-Object {",
      "  $body = @{ schemaVersion = $_.schema; backendIdentity = @{ runtimeId = $_.runtime; sourceHead = $_.observed } }",
      "  $script:fixture = @{ StatusCode = $_.status; Content = ($body | ConvertTo-Json -Compress) }",
      "  [PSCustomObject]@{ name = $_.name; state = (Get-BackendHealthState -Url 'fixture' -ExpectedSourceHead $head); healthy = (Test-BackendHealth -Url 'fixture' -ExpectedSourceHead $head) }",
      "})",
      "$script:unavailable = $true",
      "$results += [PSCustomObject]@{ name = 'unavailable'; state = (Get-BackendHealthState -Url 'fixture' -ExpectedSourceHead $head); healthy = (Test-BackendHealth -Url 'fixture' -ExpectedSourceHead $head) }",
      "$results | ConvertTo-Json -Depth 4 -Compress",
    ].join("\n"),
  ], { encoding: 'utf8', windowsHide: true, timeout: 30000 });
  assert.equal(proof.status, 0, proof.stderr || proof.stdout || String(proof.error || 'PowerShell proof failed'));
  const result = JSON.parse(proof.stdout);
  assert.deepEqual(result.map(({ name, state, healthy }) => [name, state, healthy]), [
    ['exact', 'CURRENT', true],
    ['stale', 'STALE_CANONICAL_RESPONSE', false],
    ['uppercase-stale', 'STALE_CANONICAL_RESPONSE', false],
    ['foreign', 'UNPROVEN', false],
    ['wrong-schema', 'UNPROVEN', false],
    ['unhealthy-http', 'UNPROVEN', false],
    ['malformed-head', 'UNPROVEN', false],
    ['unavailable', 'UNPROVEN', false],
  ]);
});
