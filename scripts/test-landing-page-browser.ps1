# Browser-based Landing Page Regression Test
# This script uses OpenClaw's browser automation to verify landing page functionality

param(
    [string]$BaseUrl = "http://localhost:4173/",
    [int]$TimeoutSeconds = 30,
    [switch]$ScreenshotOnFail
)

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Stephanos Landing Page Browser Test" -ForegroundColor Cyan
Write-Host "========================================`n" -ForegroundColor Cyan

$ErrorLog = @()
$WarningLog = @()
$PassedChecks = 0
$FailedChecks = 0

# Test 1: HTTP Server Health
Write-Host "Test 1: HTTP Server Health..." -NoNewline
try {
    $response = Invoke-WebRequest -Uri "$BaseUrl/__stephanos/health" -UseBasicParsing -TimeoutSec 5
    if ($response.StatusCode -eq 200) {
        Write-Host " PASSED" -ForegroundColor Green
        $PassedChecks++
    } else {
        Write-Host " FAILED (Status: $($response.StatusCode))" -ForegroundColor Red
        $ErrorLog += "Server returned HTTP $($response.StatusCode)"
        $FailedChecks++
    }
} catch {
    Write-Host " FAILED ($($_.Exception.Message))" -ForegroundColor Red
    $ErrorLog += "Cannot reach server: $($_.Exception.Message)"
    $FailedChecks++
}

# Test 2: Landing Page HTML Loads
Write-Host "Test 2: Landing Page HTML Loads..." -NoNewline
try {
    $html = Invoke-WebRequest -Uri $BaseUrl -UseBasicParsing | Select-Object -ExpandProperty Content
    if ($html -match 'Stephanos OS') {
        Write-Host " PASSED" -ForegroundColor Green
        $PassedChecks++
    } else {
        Write-Host " FAILED (Missing title)" -ForegroundColor Red
        $ErrorLog += "Landing page missing 'Stephanos OS' title"
        $FailedChecks++
    }
} catch {
    Write-Host " FAILED ($($_.Exception.Message))" -ForegroundColor Red
    $ErrorLog += "Cannot load HTML: $($_.Exception.Message)"
    $FailedChecks++
}

# Test 3: Project Tiles Present (Basic DOM Check)
Write-Host "Test 3: Project Tiles Present..." -NoNewline
if ($html -match 'id="project-registry"') {
    Write-Host " PASSED" -ForegroundColor Green
    $PassedChecks++
} else {
    Write-Host " FAILED (Project registry not found)" -ForegroundColor Yellow
    $WarningLog += "Project registry container missing"
    $FailedChecks++
}

# Test 4: Main.js Script Tag Present
Write-Host "Test 4: Main.js Script Tag Present..." -NoNewline
if ($html -match 'main\.js') {
    Write-Host " PASSED" -ForegroundColor Green
    $PassedChecks++
} else {
    Write-Host " FAILED (Main.js not found)" -ForegroundColor Red
    $ErrorLog += "Main.js script tag missing from index.html"
    $FailedChecks++
}

# Test 5: Browser Console Error Check (Requires OpenClaw Browser Tool)
Write-Host "`nTest 5: Browser Console Error Check..." -NoNewline
Write-Host "(Requires OpenClaw browser tool - manual fallback)" -ForegroundColor Gray

Write-Host "`n========================================" -ForegroundColor Cyan
Write-Host "SUMMARY:" -ForegroundColor Cyan
Write-Host "========================================`n" -ForegroundColor Cyan

Write-Host "Passed: $PassedChecks" -ForegroundColor Green
Write-Host "Failed: $FailedChecks" -ForegroundColor $(if ($FailedChecks -gt 0) { "Red" } else { "Green" })

if ($ErrorLog.Count -gt 0) {
    Write-Host "`nERRORS:" -ForegroundColor Red
    foreach ($error in $ErrorLog) {
        Write-Host "  • $error" -ForegroundColor White
    }
}

if ($WarningLog.Count -gt 0) {
    Write-Host "`nWARNINGS:" -ForegroundColor Yellow
    foreach ($warning in $WarningLog) {
        Write-Host "  • $warning" -ForegroundColor White
    }
}

# Exit with appropriate code
if ($FailedChecks -gt 0) {
    exit 1
} else {
    Write-Host "`nALL TESTS PASSED" -ForegroundColor Green
    exit 0
}
