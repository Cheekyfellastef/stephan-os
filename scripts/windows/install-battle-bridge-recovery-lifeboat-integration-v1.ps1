# Verify recovery source and its test suites without starting a service.
[CmdletBinding()]
param([switch]$TestOnly, [string]$ExpectedHead = '')

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$canonicalGit = 'C:\Program Files\Git\cmd\git.exe'
$canonicalNode = 'C:\Program Files\nodejs\node.exe'
$canonicalPowerShell = 'C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe'
foreach ($executable in @($canonicalGit, $canonicalNode, $canonicalPowerShell)) {
    if (!(Test-Path -LiteralPath $executable -PathType Leaf) -or
        ![string]::Equals((Get-Item -LiteralPath $executable).FullName, $executable, [StringComparison]::OrdinalIgnoreCase)) {
        throw 'Canonical recovery verification executable unavailable.'
    }
}
if (![string]::Equals((Get-Process -Id $PID).Path, $canonicalPowerShell, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Recovery verification requires canonical Windows PowerShell.'
}
function Get-VerifiedHead {
    $head = & $canonicalGit -C $root rev-parse --verify HEAD
    if ($LASTEXITCODE -ne 0 -or $head -notmatch '^[0-9a-f]{40}$') { throw 'Source revision unavailable.' }
    if ($ExpectedHead -and ($ExpectedHead -notmatch '^[0-9a-f]{40}$' -or $head -ne $ExpectedHead)) { throw 'Source revision mismatch.' }
    $changes = & $canonicalGit -C $root status --porcelain=v1 --untracked-files=all --ignore-submodules=none
    if ($LASTEXITCODE -ne 0 -or $changes) { throw 'Source checkout must be clean.' }
    return $head
}

$head = Get-VerifiedHead
$backend = 'stephanos-server/services/permanentBackendRecoveryV1.mjs'
$backendTest = 'stephanos-server/services/permanentBackendRecoveryV1.test.mjs'
$gateway = 'scripts/windows/install-stephanos-gateway-task.ps1'
$gatewayTest = 'scripts/windows/test-install-stephanos-gateway-task.ps1'
$required = @($backend, $backendTest, $gateway, $gatewayTest,
    'scripts/windows/install-battle-bridge-recovery-lifeboat-v1.ps1',
    'scripts/windows/run-battle-bridge-recovery-lifeboat-active-v1.ps1',
    'scripts/windows/battle-bridge-lifeboat-fixed-control-plane-actions-v1.ps1')
Push-Location -LiteralPath $root
try {
    foreach ($path in $required) {
        & $canonicalGit ls-files --error-unmatch -- $path | Out-Null
        if ($LASTEXITCODE -ne 0 -or !(Test-Path -LiteralPath $path -PathType Leaf)) { throw "Missing tracked source file: $path" }
    }
    & $canonicalNode --check $backend
    if ($LASTEXITCODE -ne 0) { throw 'Backend module syntax check failed.' }
    $source = Get-Content -LiteralPath $backend -Raw
    foreach ($name in 'detectStaleBackend','preserveRuntimeState','replaceBackend','verifyBackendHealth','rollbackFromBackup') {
        if ($source -notmatch "export async function $name\b") { throw "Missing backend export: $name" }
    }
    $tokens = $null
    $errors = $null
    $ast = [Management.Automation.Language.Parser]::ParseFile((Resolve-Path $gateway).Path, [ref]$tokens, [ref]$errors)
    $observer = $ast.Find({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Read-GatewayObservation'}, $true)
    if ($errors -or !$observer) { throw 'Gateway installer syntax or observation function check failed.' }
    if ($TestOnly) {
        if ((Get-VerifiedHead) -ne $head) { throw 'Source revision changed.' }
        Write-Output "Static recovery source checks passed for ${head}."
        return
    }
    # The backend suite creates a fixed-name fixture under its working directory.
    $scratchPath = [IO.Path]::GetTempFileName()
    Remove-Item -LiteralPath $scratchPath
    $fixture = New-Item -Path $scratchPath -ItemType Directory
    $backendTestPath = (Resolve-Path $backendTest).Path
    Push-Location -LiteralPath $fixture.FullName
    try {
        & $canonicalNode --test $backendTestPath | Out-Host
        if ($LASTEXITCODE -ne 0) { throw 'Backend recovery suite failed.' }
    } finally {
        Pop-Location
        if (!(Get-ChildItem -Force -LiteralPath $fixture.FullName)) { [IO.Directory]::Delete($fixture.FullName) }
    }
    & $canonicalPowerShell -NoProfile -NonInteractive -File $gatewayTest | Out-Host
    if ($LASTEXITCODE -ne 0) { throw 'Gateway installer suite failed.' }
    if ((Get-VerifiedHead) -ne $head) { throw 'Source revision changed.' }
    $receipt = [ordered]@{
        schemaVersion = 'stephanos.recovery-source-verification.v1'
        sourceHead = $head
        observedAtUtc = [DateTime]::UtcNow.ToString('o')
        checkedFiles = $required
        passedSuites = @($backendTest, $gatewayTest)
        verificationExecutables = [ordered]@{
            git = $canonicalGit
            node = $canonicalNode
            windowsPowerShell = $canonicalPowerShell
        }
        productionIntegrationExercised = $false
    } | ConvertTo-Json
    $store = Join-Path $env:LOCALAPPDATA 'Stephanos\BattleBridgeRecoveryLifeboat'
    if (Test-Path -LiteralPath $store -PathType Container) {
        $receipt | Out-File -LiteralPath (Join-Path $store "source-verification-${head}.json") -Encoding UTF8
    }
    Write-Output $receipt
} finally {
    Pop-Location
}
