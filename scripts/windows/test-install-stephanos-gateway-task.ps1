[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$installer = Join-Path $PSScriptRoot 'install-stephanos-gateway-task.ps1'
$fixture = Join-Path ([System.IO.Path]::GetTempPath()) ("openclaw task test {0}" -f [guid]::NewGuid())
$windows = Join-Path $fixture 'Documents\GitHub\stephan-os\scripts\windows'
$claw = Join-Path $fixture '.openclaw'
New-Item -ItemType Directory -Path $windows,$claw | Out-Null
$oldProfile = $env:USERPROFILE
try {
    $env:USERPROFILE = $fixture
    $shellPath = (Get-Process -Id $PID).Path
    [System.IO.File]::WriteAllText((Join-Path $windows 'run-stephanos-scheduled-task-windowless.vbs'), '')
    [System.IO.File]::WriteAllText((Join-Path $claw 'gateway.cmd'), '')
    $probe = Join-Path $windows 'probe-battle-bridge-recovery-mesh.ps1'
    foreach ($ready in 'false','true') {
        $data = '{"openclawGateway":{"healthy":' + $ready + ',"task":{"present":true}}}'
        [System.IO.File]::WriteAllText($probe, 'param([ValidateSet("Inspect")][string] $Mode)' + [Environment]::NewLine + "'" + $data + "'")
        $output = & $shellPath -NoProfile -File $installer -Verify
        $expected = if ($ready -eq 'true') { 0 } else { 1 }
        if ($LASTEXITCODE -ne $expected -or "$output" -notmatch "Status: $ready") { throw "Incorrect gateway verification for ready=$ready : $output" }
    }
    $output = & $shellPath -NoProfile -File $installer -WhatIf
    if ($LASTEXITCODE -ne 0 -or "$output" -notmatch 'What if') { throw 'Dry run did not report the proposed registration.' }
    Write-Output 'Passed gateway offline, ready and dry-run tests.'
} finally {
    $env:USERPROFILE = $oldProfile
    $resolved = (Resolve-Path -LiteralPath $fixture).Path
    $tempRoot = (Resolve-Path -LiteralPath ([System.IO.Path]::GetTempPath())).Path.TrimEnd('\')
    if ([System.IO.Path]::GetDirectoryName($resolved) -ne $tempRoot -or
        [System.IO.Path]::GetFileName($resolved) -notmatch '^openclaw task test [0-9a-f-]{36}$') {
        throw 'Unexpected fixture directory.'
    }
    Remove-Item -LiteralPath $resolved -Recurse -Force
}
