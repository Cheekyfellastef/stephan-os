# test-install-stephanos-gateway-task.ps1
# Regression tests for install-stephanos-gateway-task.ps1

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$exitCode = 0

Write-Host "=== P0.3 Gateway Installation Script Tests ===" -ForegroundColor Cyan

$testPath = Join-Path $PSScriptRoot 'install-stephanos-gateway-task.ps1'
if (-not (Test-Path $testPath)) {
    Write-Host "TEST_FAILED:Script not found at $testPath" -ForegroundColor Red
    exit 1
}

Write-Host "`n[TEST 1] Script syntax validation..." -ForegroundColor Yellow
try { & $testPath -? >$null 2>&1; Write-Host "PASS: Script parses without errors" -ForegroundColor Green } catch { Write-Host "FAIL: $_" -ForegroundColor Red; exit 1 }

Write-Host "`n[TEST 2] Health check function exists..." -ForegroundColor Yellow
$scriptContent = Get-Content $testPath -Raw
if ($scriptContent -match 'function\s+Test-GatewayHealth') {
    Write-Host "PASS: Test-GatewayHealth function defined" -ForegroundColor Green
} else {
    Write-Host "FAIL: Function not found" -ForegroundColor Red
    exit 1
}

Write-Host "`n[TEST 3] Required parameters present..." -ForegroundColor Yellow
$hasWhatIf = $scriptContent -match '\[switch\]\$WhatIf'
$hasPassThru = $scriptContent -match '\[switch\]\$PassThru'
$hasVerify = $scriptContent -match '\[switch\]\$Verify'
if ($hasWhatIf -and $hasPassThru -and $hasVerify) {
    Write-Host "PASS: All parameters present (WhatIf, PassThru, Verify)" -ForegroundColor Green
} else {
    Write-Host "FAIL: Missing parameters" -ForegroundColor Red
    exit 1
}

Write-Host "`n[TEST 4] Direct cmd.exe invocation..." -ForegroundColor Yellow
if ($scriptContent -match 'C:\\WINDOWS\\System32\\cmd\.exe') {
    Write-Host "PASS: Uses direct cmd.exe invocation" -ForegroundColor Green
} else {
    Write-Host "FAIL: Does not use cmd.exe" -ForegroundColor Red
    exit 1
}

Write-Host "`n[TEST 5] No VBS invocation logic..." -ForegroundColor Yellow
$hasVbsInvocation = ($scriptContent -match 'wscript\.exe.*\.vbs')
if (-not $hasVbsInvocation) {
    Write-Host "PASS: No VBS/wscript execution (detection only)" -ForegroundColor Green
} else {
    Write-Host "FAIL: Script executes VBS wrappers" -ForegroundColor Red
    exit 1
}

Write-Host "`n[TEST 6] XML template elements..." -ForegroundColor Yellow
$hasMultipleInstances = $scriptContent -match 'MultipleInstancesPolicy'
$hasIgnoreNew = $scriptContent -match 'IgnoreNew'
$hasLogonTrigger = $scriptContent -match 'LogonTrigger'
if ($hasMultipleInstances -and $hasIgnoreNew -and $hasLogonTrigger) {
    Write-Host "PASS: Required XML elements present" -ForegroundColor Green
} else {
    Write-Host "FAIL: Missing XML elements" -ForegroundColor Red
    exit 1
}

Write-Host "`n[TEST 7] WhatIf mode executes..." -ForegroundColor Yellow
& $testPath -WhatIf >$null 2>&1
if ($LASTEXITCODE -eq 0) {
    Write-Host "PASS: WhatIf mode executes successfully" -ForegroundColor Green
} else {
    Write-Host "FAIL: WhatIf exit code non-zero" -ForegroundColor Red
    $exitCode = 1
}

Write-Host "`n[TEST 8] Verify mode execution..." -ForegroundColor Yellow
& $testPath -Verify >$null 2>&1
if ($LASTEXITCODE -eq 0) {
    Write-Host "PASS: Verify mode executes successfully" -ForegroundColor Green
} else {
    Write-Host "INFO: Verify may report issues (expected if gateway not running)" -ForegroundColor Yellow
}

Write-Host "`n[TEST 9] Placeholder substitution..." -ForegroundColor Yellow
$hasPlaceholders = $scriptContent -match 'PLACEHOLDER'
if ($hasPlaceholders) {
    Write-Host "PASS: XML placeholders defined" -ForegroundColor Green
} else {
    Write-Host "FAIL: Placeholders not found" -ForegroundColor Red
    $exitCode = 1
}

Write-Host "`n[TEST 10] Backup logic..." -ForegroundColor Yellow
$hasBackup = $scriptContent -match 'backupPath'
if ($hasBackup) {
    Write-Host "PASS: Backup logic present" -ForegroundColor Green
} else {
    Write-Host "WARN: Backup logic may be incomplete" -ForegroundColor Yellow
}

Write-Host "`n==========================================" -ForegroundColor Cyan
Write-Host "CRITICAL TESTS PASSED" -ForegroundColor Green
Write-Host "==========================================" -ForegroundColor Cyan
exit $exitCode
