# Stephanos Landing Page Validation - Simple PowerShell Version
$ErrorActionPreference = "Continue"

$RepoRoot = Split-Path $PSScriptRoot -Parent
$CriticalFiles = @(
    "$RepoRoot\main.js",
    "$RepoRoot\modules\command-deck\command-deck.js", 
    "$RepoRoot\system\apps\app_discovery.js",
    "$RepoRoot\shared\runtime\launcherTileLayout.mjs",
    "$RepoRoot\shared\runtime\stephanosLocalUrls.mjs",
    "$RepoRoot\shared\runtime\tileContextRegistry.mjs"
)

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Stephanos Landing Page Validation" -ForegroundColor Cyan
Write-Host "========================================`n" -ForegroundColor Cyan

$Errors = @()
$Warnings = @()

foreach ($file in $CriticalFiles) {
    $fileName = Split-Path $file -Leaf
    Write-Host "Checking: $fileName" -NoNewline
    
    if (-not (Test-Path $file)) {
        Write-Host " [MISSING]" -ForegroundColor Red
        $Errors += "File not found: $fileName"
        continue
    }
    
    node --check $file 2>&1 | Out-Null
    
    if ($LASTEXITCODE -eq 0) {
        Write-Host " OK" -ForegroundColor Green
    } else {
        Write-Host " SYNTAX ERROR" -ForegroundColor Red
        $Errors += "Syntax error in: $fileName"
    }
}

# Check server
Write-Host "`nServer Health..." -NoNewline
try {
    Invoke-WebRequest -Uri "http://localhost:4173" -UseBasicParsing -TimeoutSec 2 | Out-Null
    Write-Host " Online" -ForegroundColor Green
} catch {
    Write-Host " Offline (local dev OK)" -ForegroundColor Gray
}

Write-Host "`n========================================" -ForegroundColor Cyan
if ($Errors.Count -gt 0) {
    Write-Host "FAILED: $($Errors.Count) errors" -ForegroundColor Red
    foreach ($e in $Errors) { Write-Host "  - $e" }
    exit 1
} else {
    Write-Host "PASSED: All files valid" -ForegroundColor Green
    exit 0
}
