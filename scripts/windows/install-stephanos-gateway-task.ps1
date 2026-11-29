# install-stephanos-gateway-task.ps1
# Installs/replaces the OpenClaw Gateway scheduled task with direct cmd.exe invocation

[CmdletBinding()]
param(
    [switch]$WhatIf,
    [switch]$PassThru,
    [switch]$Verify
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$TASK_NAME = 'OpenClaw Gateway'
$GATEWAY_CMD_PATH = "$env:USERPROFILE\.openclaw\gateway.cmd"
$GATEWAY_LOG_PATH = "$env:USERPROFILE\.openclaw\gateway-task-startup.log"
$OPENCLAW_DIR = "$env:USERPROFILE\.openclaw"

function Test-GatewayHealth {
    param([switch]$Verbose)
    $health = $true
    $issues = @()
    
    $gatewayProcesses = Get-Process -Name 'node' -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -match 'gateway' }
    
    if ($gatewayProcesses.Count -gt 1) {
        $health = $false
        $issues += "DUPLICATE_GATEWAY_PROCESSES:$($gatewayProcesses.Count) instances"
    } elseif ($gatewayProcesses.Count -eq 0) {
        $issues += "NO_GATEWAY_PROCESS:Not currently running"
    }
    
    $taskQuery = schtasks /Query /TN $TASK_NAME 2>&1 | Select-String -Pattern $TASK_NAME
    if (-not $taskQuery) {
        $health = $false
        $issues += "SCHEDULED_TASK_MISSING:Task not found"
    } else {
        $taskXmlContent = schtasks /Query /TN $TASK_NAME /XML 2>&1
        if ($taskXmlContent -match 'wscript|\.vbs') {
            $health = $false
            $issues += "INCORRECT_INVOCATION:Uses VBS wrapper"
        } elseif (-not ($taskXmlContent -match 'cmd\.exe')) {
            $health = $false
            $issues += "INCORRECT_INVOCATION:Does not use cmd.exe"
        }
    }
    
    return [pscustomobject]@{
        healthy = $health
        issueCount = $issues.Count
        issues = $issues
        processCount = $gatewayProcesses.Count
        taskExists = ($null -ne $taskQuery)
    }
}

if ($Verify) {
    Write-Host "=== Gateway Health Check ==="
    $result = Test-GatewayHealth
    Write-Output "Status: $($result.healthy)"
    if ($result.issueCount -gt 0) { foreach ($issue in $result.issues) { Write-Output "  - $issue" } }
    $exitCode = 1
    if ($result.healthy) { $exitCode = 0 }
    exit $exitCode
}

$currentUsername = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$userSid = (New-Object System.Security.Principal.NTAccount($currentUsername)).Translate([System.Security.Principal.SecurityIdentifier]).Value
$usernameParts = $currentUsername -replace '\\', '/' -split '/'
$triggerUser = if ($usernameParts.Length -eq 2) { $currentUsername } else { "${env:COMPUTERNAME}\${$usernameParts[0]}" }

if (-not (Test-Path $GATEWAY_CMD_PATH)) { throw "GATEWAY_CMD_MISSING:$GATEWAY_CMD_PATH" }

$xmlTemplate = `
'<?xml version="1.0" encoding="UTF-16"?>',
'<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">',
'  <RegistrationInfo><Description>OpenClaw Gateway</Description><URI>\OpenClaw Gateway</URI></RegistrationInfo>',
'  <Principals><Principal id="Author"><UserId>SID_PLACEHOLDER</UserId><LogonType>InteractiveToken</LogonType><RunLevel>HighestAvailable</RunLevel></Principal></Principals>',
'  <Settings><DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries><StopIfGoingOnBatteries>false</StopIfGoingOnBatteries><ExecutionTimeLimit>PT0S</ExecutionTimeLimit><MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy></Settings>',
'  <Triggers><LogonTrigger><UserId>USER_PLACEHOLDER</UserId></LogonTrigger></Triggers>',
'  <Actions Context="Author"><Exec><Command>C:\WINDOWS\System32\cmd.exe</Command><Arguments>/d /s /c "CMD_PLACEHOLDER >> LOG_PLACEHOLDER"</Arguments><WorkingDirectory>DIR_PLACEHOLDER</WorkingDirectory></Exec></Actions>',
'</Task>' -join "`n"

$xmlTemplate = $xmlTemplate -replace 'SID_PLACEHOLDER', $userSid
$xmlTemplate = $xmlTemplate -replace 'USER_PLACEHOLDER', $triggerUser
$xmlTemplate = $xmlTemplate -replace 'CMD_PLACEHOLDER', $GATEWAY_CMD_PATH
$xmlTemplate = $xmlTemplate -replace 'LOG_PLACEHOLDER', $GATEWAY_LOG_PATH
$xmlTemplate = $xmlTemplate -replace 'DIR_PLACEHOLDER', $OPENCLAW_DIR

$taskExists = (schtasks /Query /TN $TASK_NAME 2>&1 | Select-String -Pattern $TASK_NAME) -ne $null

if ($WhatIf) {
    $action = if ($taskExists) { 'update' } else { 'create' }
    Write-Host "Would $action task '$TASK_NAME'"
    Write-Host "Command: C:\WINDOWS\System32\cmd.exe"
    Write-Host "Args: /d /s /c `"$GATEWAY_CMD_PATH`" >> `"$GATEWAY_LOG_PATH`""
    exit 0
}

$tempXml = "$env:TEMP\gateway-task-$((Get-Random -Minimum 1000 -Maximum 9999)).xml"
$xmlTemplate | Out-File -FilePath $tempXml -Encoding Unicode
$backupPath = ''

if ($taskExists) {
    $backupPath = "$env:TEMP\gateway-backup-$(Get-Date -Format 'yyyyMMdd-HHmmss').xml"
    schtasks /Query /TN $TASK_NAME /XML > $backupPath 2>&1 | Out-Null
}

$result = schtasks /Create /TN $TASK_NAME /XML $tempXml 2>&1
Remove-Item $tempXml -ErrorAction SilentlyContinue

if ($LASTEXITCODE -ne 0) {
    if ($backupPath) { schtasks /Change /TN $TASK_NAME /XML $backupPath 2>&1 | Out-Null }
    throw "TASK_REGISTRATION_FAILED:$(Get-Content $result -Raw)"
}

$finalAction = if ($taskExists) { 'updated' } else { 'created' }
Write-Output "Successfully $finalAction task '$TASK_NAME'"
Write-Output "Gateway configured for direct cmd.exe invocation on logon"
