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
