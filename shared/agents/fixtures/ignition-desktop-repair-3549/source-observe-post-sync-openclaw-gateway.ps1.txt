[CmdletBinding()]
param()

# A bounded reader for the original post-sync owner. It has no task, process,
# configuration, token, model, session or plugin mutation operation.
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
function Fail-Observation([string]$Reason) {
    [ordered]@{ ok = $false; blocker = $Reason } | ConvertTo-Json -Compress
    exit 1
}
function Get-TextDigest([string]$Value) {
    $algorithm = [Security.Cryptography.SHA256]::Create()
    try { return ([BitConverter]::ToString($algorithm.ComputeHash([Text.Encoding]::UTF8.GetBytes($Value)))).Replace('-', '').ToLowerInvariant() }
    finally { $algorithm.Dispose() }
}
function Get-BytesDigest([byte[]]$Value) {
    $algorithm = [Security.Cryptography.SHA256]::Create()
    try { return ([BitConverter]::ToString($algorithm.ComputeHash($Value))).Replace('-', '').ToLowerInvariant() }
    finally { $algorithm.Dispose() }
}
function Get-OptionalProperty($Value, [string]$Name) {
    if ($null -eq $Value) { return $null }
    $property = $Value.PSObject.Properties[$Name]
    if ($null -eq $property) { return $null }
    return $property.Value
}
try {
    $profileRoot = [IO.Path]::GetFullPath($env:USERPROFILE)
    $repoRoot = Join-Path $profileRoot 'Documents\GitHub\stephan-os'
    $packageRoot = Join-Path $repoRoot 'integrations\openclaw\stephanos-builder-provider'
    $hostRoot = Join-Path $env:APPDATA 'npm\node_modules\openclaw'
    $expectedExecutable = Join-Path $env:ProgramFiles 'nodejs\node.exe'
    $expectedEntry = Join-Path $hostRoot 'dist\index.js'
    $configPath = Join-Path $profileRoot '.openclaw\openclaw.json'
    foreach ($entry in @($repoRoot, $packageRoot, $hostRoot, $expectedExecutable, $expectedEntry, $configPath)) {
        $item = Get-Item -LiteralPath $entry -Force
        if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { Fail-Observation 'OPENCLAW_GATEWAY_REPARSE_POINT_UNPROVEN' }
    }
    $listeners = @(Get-NetTCPConnection -State Listen -LocalPort 18789 -ErrorAction Stop)
    if ($listeners.Count -lt 1 -or $listeners.Count -gt 2) { Fail-Observation 'OPENCLAW_GATEWAY_LISTENER_UNPROVEN' }
    if (@($listeners | Where-Object { $_.LocalAddress -notin @('127.0.0.1', '::1') }).Count -ne 0) { Fail-Observation 'OPENCLAW_GATEWAY_LISTENER_NOT_LOOPBACK' }
    $ownerIds = @($listeners | Select-Object -ExpandProperty OwningProcess -Unique)
    if ($ownerIds.Count -ne 1 -or [uint32]$ownerIds[0] -eq 0) { Fail-Observation 'OPENCLAW_GATEWAY_PROCESS_AMBIGUOUS' }
    $gateway = Get-CimInstance -ClassName Win32_Process -Filter ('ProcessId = ' + [uint32]$ownerIds[0]) -OperationTimeoutSec 5
    if ($null -eq $gateway -or $gateway.ExecutablePath -ine $expectedExecutable -or [uint32]$gateway.SessionId -eq 0) { Fail-Observation 'OPENCLAW_GATEWAY_PROCESS_IDENTITY_UNPROVEN' }
    $arguments = @([regex]::Matches([string]$gateway.CommandLine, '"[^"]*"|[^\s"]+') | ForEach-Object { $_.Value.Trim('"') })
    if ($arguments.Count -ne 5 -or $arguments[0] -ine $expectedExecutable -or $arguments[1] -ine $expectedEntry -or $arguments[2] -cne 'gateway' -or $arguments[3] -cne '--port' -or $arguments[4] -cne '18789') { Fail-Observation 'OPENCLAW_GATEWAY_ARGUMENTS_UNPROVEN' }
    $owner = Invoke-CimMethod -InputObject $gateway -MethodName GetOwnerSid -OperationTimeoutSec 5
    $currentSid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    if ($owner.ReturnValue -ne 0 -or $owner.Sid -cne $currentSid) { Fail-Observation 'OPENCLAW_GATEWAY_PRINCIPAL_UNPROVEN' }
    $birth = $gateway.CreationDate.ToUniversalTime()
    if ((Get-Item -LiteralPath $expectedEntry).LastWriteTimeUtc -gt $birth) { Fail-Observation 'OPENCLAW_GATEWAY_HOST_SOURCE_CHANGED' }
    $configBefore = Get-Item -LiteralPath $configPath -Force
    if ($configBefore.Length -gt 8MB) { Fail-Observation 'OPENCLAW_GATEWAY_CONFIG_LIMIT_EXCEEDED' }
    $configBytes = [IO.File]::ReadAllBytes($configPath)
    $configAfter = Get-Item -LiteralPath $configPath -Force
    if ($configBytes.Length -ne $configBefore.Length -or $configAfter.Length -ne $configBefore.Length -or $configAfter.CreationTimeUtc.Ticks -ne $configBefore.CreationTimeUtc.Ticks -or $configAfter.LastWriteTimeUtc.Ticks -ne $configBefore.LastWriteTimeUtc.Ticks -or ($configAfter.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { Fail-Observation 'OPENCLAW_GATEWAY_CONFIG_CHANGED_DURING_READ' }
    $configuration = [Text.Encoding]::UTF8.GetString($configBytes).TrimStart([char]0xFEFF) | ConvertFrom-Json
    $configDigest = Get-BytesDigest $configBytes
    $gatewayConfig = Get-OptionalProperty $configuration 'gateway'
    $mode = Get-OptionalProperty $gatewayConfig 'mode'
    $port = Get-OptionalProperty $gatewayConfig 'port'
    $bind = Get-OptionalProperty $gatewayConfig 'bind'
    if (($null -ne $mode -and $mode -cne 'local') -or ($null -ne $port -and $port -ne 18789) -or ($null -ne $bind -and $bind -cne 'loopback')) { Fail-Observation 'OPENCLAW_GATEWAY_LOCAL_CONFIG_UNPROVEN' }
    $plugins = Get-OptionalProperty $configuration 'plugins'
    $entries = Get-OptionalProperty $plugins 'entries'
    $builder = Get-OptionalProperty $entries 'stephanos-builder-provider'
    if ((Get-OptionalProperty $builder 'enabled') -ne $true) { Fail-Observation 'OPENCLAW_BUILDER_NOT_ENABLED' }
    $load = Get-OptionalProperty $plugins 'load'
    $loadPaths = @(Get-OptionalProperty $load 'paths')
    $matches = @($loadPaths | Where-Object { $_ -is [string] -and [IO.Path]::GetFullPath($_).TrimEnd('\') -ieq $packageRoot })
    if ($matches.Count -ne 1) { Fail-Observation 'OPENCLAW_BUILDER_SOURCE_PATH_UNPROVEN' }
    $version = (Get-Content -LiteralPath (Join-Path $hostRoot 'package.json') -Raw | ConvertFrom-Json).version
    if ($version -cne '2026.11.6') { Fail-Observation 'OPENCLAW_GATEWAY_HOST_VERSION_UNSUPPORTED' }
    $gatewayAfter = Get-CimInstance -ClassName Win32_Process -Filter ('ProcessId = ' + [uint32]$ownerIds[0]) -OperationTimeoutSec 5
    if ($null -eq $gatewayAfter -or $gatewayAfter.CreationDate.ToUniversalTime().Ticks -ne $birth.Ticks -or $gatewayAfter.ExecutablePath -cne $gateway.ExecutablePath -or $gatewayAfter.CommandLine -cne $gateway.CommandLine -or $gatewayAfter.SessionId -ne $gateway.SessionId) { Fail-Observation 'OPENCLAW_GATEWAY_IDENTITY_CHANGED_DURING_READ' }
    [ordered]@{
        ok = $true
        gateway = [ordered]@{
            processId = [uint32]$gateway.ProcessId
            startedAtUtc = $birth.ToString('yyyy-MM-ddTHH:mm:ss.fffffffZ')
            ownerSidSha256 = Get-TextDigest $currentSid
            executableSha256 = (Get-FileHash -LiteralPath $expectedExecutable -Algorithm SHA256).Hash.ToLowerInvariant()
            entrySha256 = (Get-FileHash -LiteralPath $expectedEntry -Algorithm SHA256).Hash.ToLowerInvariant()
            configSha256 = $configDigest
            version = $version
        }
    } | ConvertTo-Json -Depth 5 -Compress
} catch { Fail-Observation 'OPENCLAW_GATEWAY_OBSERVATION_FAILED' }
