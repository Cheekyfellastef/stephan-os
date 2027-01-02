[CmdletBinding()]
param(
    [ValidateSet('prelaunch', 'running', 'complete')]
    [string]$Phase = 'prelaunch',
    [int]$ProcessId = 0,
    [string]$SessionId = ''
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$repositoryRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$workspaceRoot = Join-Path $env:USERPROFILE 'Documents\Stephanos-openclaw-workspace'
$vrRoot = Join-Path $workspaceRoot 'vr'
$admissionPath = Join-Path $vrRoot 'starfield2vr-title-screen-admission.json'
$hostBindingPath = Join-Path $vrRoot 'starfield2vr-title-screen-host-binding.json'
$providerCachePath = Join-Path $vrRoot 'starfield-vr-provider-cache.json'
$providerSlotReceiptPath = Join-Path $vrRoot 'starfield-vr-provider-slot-current.json'
$providerPreferencePath = Join-Path $vrRoot 'starfield-vr-provider-preference.json'
$consumedPath = Join-Path $vrRoot 'starfield2vr-title-screen-consumed.json'
$completionPath = Join-Path $vrRoot 'starfield2vr-title-screen-completion.json'
$expectedSourcePath = Join-Path $repositoryRoot 'scripts\windows\starfield2vr-title-screen-adapter.ps1'

function Get-Field {
    param($Object, [Parameter(Mandatory)][string]$Name)
    if ($null -eq $Object) { return $null }
    $property = $Object.PSObject.Properties[$Name]
    if ($null -eq $property) { return $null }
    return $property.Value
}

function Fail-Adapter {
    param([Parameter(Mandatory)][string]$Blocker)
    [ordered]@{
        ok = $false
        verdict = 'STARFIELD2VR_TITLE_SCREEN_ADAPTER_BLOCKED'
        blocker = $Blocker
    } | ConvertTo-Json -Depth 20 -Compress
    exit 2
}

function Read-FixedJson {
    param([Parameter(Mandatory)][string]$Path)
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { Fail-Adapter ('fixed-file-missing:' + $Path) }
    try { return (Get-Content -LiteralPath $Path -Raw | ConvertFrom-Json) }
    catch { Fail-Adapter ('fixed-json-invalid:' + $Path) }
}

function Get-FixedSha256 {
    param([Parameter(Mandatory)][string]$Path)
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { Fail-Adapter ('fixed-file-missing:' + $Path) }
    try { return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant() }
    catch { Fail-Adapter ('fixed-file-hash-failed:' + $Path) }
}

function ConvertTo-CanonicalJson {
    param($Value)
    if ($null -eq $Value) { return 'null' }
    if ($Value -is [string]) { return ($Value | ConvertTo-Json -Compress) }
    if ($Value -is [bool]) { return (($Value.ToString()).ToLowerInvariant()) }
    if ($Value -is [byte] -or $Value -is [int16] -or $Value -is [int32] -or
        $Value -is [int64] -or $Value -is [uint16] -or $Value -is [uint32] -or
        $Value -is [uint64] -or $Value -is [single] -or $Value -is [double] -or
        $Value -is [decimal]) { return ($Value | ConvertTo-Json -Compress) }
    if ($Value -is [System.Collections.IDictionary]) {
        $pairs = @($Value.Keys | Sort-Object | ForEach-Object {
            ([string]$_ | ConvertTo-Json -Compress) + ':' + (ConvertTo-CanonicalJson $Value[$_])
        })
        return '{' + ($pairs -join ',') + '}'
    }
    if ($Value -is [System.Collections.IEnumerable] -and -not ($Value -is [hashtable])) {
        $items = @($Value | ForEach-Object { ConvertTo-CanonicalJson $_ })
        return '[' + ($items -join ',') + ']'
    }
    $properties = @($Value.PSObject.Properties |
        Where-Object { $_.MemberType -in @('NoteProperty', 'Property') } |
        Sort-Object Name)
    $pairs = @($properties | ForEach-Object {
        ([string]$_.Name | ConvertTo-Json -Compress) + ':' + (ConvertTo-CanonicalJson $_.Value)
    })
    return '{' + ($pairs -join ',') + '}'
}

function Get-CanonicalSha256 {
    param($Value)
    $text = ConvertTo-CanonicalJson $Value
    $sha = [System.Security.Cryptography.SHA256]::Create()
    try {
        $bytes = [System.Text.Encoding]::UTF8.GetBytes($text)
        return ([System.BitConverter]::ToString($sha.ComputeHash($bytes))).Replace('-', '').ToLowerInvariant()
    }
    finally { $sha.Dispose() }
}

if (-not [string]::Equals(
    [System.IO.Path]::GetFullPath($PSCommandPath),
    [System.IO.Path]::GetFullPath($expectedSourcePath),
    [System.StringComparison]::OrdinalIgnoreCase
)) {
    Fail-Adapter 'title-screen-adapter-source-path-not-canonical'
}

$sourceSha256 = Get-FixedSha256 -Path $PSCommandPath
$admission = Read-FixedJson -Path $admissionPath
if ((Get-Field $admission 'schemaVersion') -ne 'stephanos.starfield2vr.title-screen-admission.v1' -or
    (Get-Field $admission 'scope') -ne 'title-screen-only' -or
    (Get-Field $admission 'verdict') -ne 'STARFIELD2VR_TITLE_SCREEN_ADMISSION_READY' -or
    (Get-Field $admission 'provider') -ne 'starfield2vr' -or
    (Get-Field $admission 'attemptNumber') -ne 1 -or
    (Get-Field $admission 'consumed') -ne $false) {
    Fail-Adapter 'title-screen-admission-envelope-invalid'
}

$adapter = Get-Field $admission 'adapter'
if ((Get-Field $adapter 'sourcePath') -ne 'scripts/windows/starfield2vr-title-screen-adapter.ps1' -or
    ([string](Get-Field $adapter 'sourceSha256')).ToLowerInvariant() -ne $sourceSha256) {
    Fail-Adapter 'title-screen-adapter-source-binding-invalid'
}

$attemptId = [string](Get-Field $admission 'attemptId')
$hostBinding = Get-Field $admission 'hostBinding'
$hostBindingReceipt = Read-FixedJson -Path $hostBindingPath
if ((ConvertTo-CanonicalJson $hostBindingReceipt) -ne (ConvertTo-CanonicalJson $hostBinding)) {
    Fail-Adapter 'title-screen-host-binding-receipt-mismatch'
}
$hostBindingPayload = [ordered]@{}
foreach ($property in @($hostBindingReceipt.PSObject.Properties |
    Where-Object { $_.MemberType -in @('NoteProperty', 'Property') -and $_.Name -ne 'receiptSha256' })) {
    $hostBindingPayload[$property.Name] = $property.Value
}
if (([string](Get-Field $hostBindingReceipt 'receiptSha256')).ToLowerInvariant() -ne
    (Get-CanonicalSha256 $hostBindingPayload)) {
    Fail-Adapter 'title-screen-host-binding-receipt-digest-invalid'
}
$hostId = [string](Get-Field $adapter 'hostId')
$admissionSessionId = [string](Get-Field $adapter 'sessionId')
if ($SessionId -and $SessionId -ne $admissionSessionId) { Fail-Adapter 'title-screen-adapter-session-mismatch' }
$sessionId = if ($SessionId) { $SessionId } else { $admissionSessionId }
if (-not $hostId -or -not $sessionId -or $sessionId -ne [string](Get-Field $hostBinding 'sessionId') -or
    $hostId -ne [string](Get-Field $hostBinding 'hostId')) {
    Fail-Adapter 'title-screen-host-binding-identity-invalid'
}

$admissionSha256 = Get-FixedSha256 -Path $admissionPath
$slotDigest = Get-FixedSha256 $providerSlotReceiptPath
$slotReceipt = Read-FixedJson -Path $providerSlotReceiptPath
$slotTransaction = Get-Field $slotReceipt 'transaction'
$expectedSlotVerdict = if ($Phase -eq 'complete') { 'STARFIELD_VR_PROVIDER_SLOT_RESTORED' } else { 'STARFIELD_VR_PROVIDER_SLOT_READY' }
$expectedSlotState = if ($Phase -eq 'complete') { 'ROLLED_BACK' } else { 'COMMITTED' }
$txId = [string](Get-Field $slotTransaction 'id')
$priorDigest = [string](Get-Field (Get-Field (Get-Field $admission 'rollback') 'slot') 'previousReceiptSha256')
if ((Get-Field $slotReceipt 'schemaVersion') -ne 'stephanos.starfield-vr-provider-slot-receipt.v1' -or
    (Get-Field $slotReceipt 'verdict') -cne $expectedSlotVerdict -or
    (Get-Field $slotReceipt 'applied') -ne $true -or
    (Get-Field $slotReceipt 'provider') -ne 'starfield2vr' -or
    (Get-Field $slotReceipt 'scope') -ne 'title-screen-only' -or
        ([string](Get-Field $slotReceipt 'titleAdmissionSha256')).ToLowerInvariant() -ne $admissionSha256 -or
    (Get-Field $slotTransaction 'state') -cne $expectedSlotState -or
    (Get-Field $slotTransaction 'attemptId') -cne $attemptId -or
    (Get-Field $slotTransaction 'previousReceiptSha256') -cne $priorDigest -or
    $txId -cnotmatch '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$' -or
    [string](Get-Field $slotReceipt 'hostBindingReceiptSha256') -cne (Get-FixedSha256 $hostBindingPath)) {
    Fail-Adapter 'title-screen-provider-slot-receipt-invalid'
}

$preferenceSha256 = Get-FixedSha256 -Path $providerPreferencePath
$rollback = Get-Field $admission 'rollback'
$preferenceBinding = Get-Field $rollback 'providerPreference'
if ($preferenceSha256 -ne ([string](Get-Field $preferenceBinding 'sha256')).ToLowerInvariant()) {
    Fail-Adapter 'title-screen-provider-preference-changed'
}

$game = Get-Field $admission 'game'
$gameExecutablePath = [string](Get-Field $game 'executablePath')
$gameRoot = [string](Get-Field $game 'installationRoot')
if (-not [System.IO.Path]::IsPathRooted($gameExecutablePath) -or
    [System.IO.Path]::GetFileName($gameExecutablePath) -ine 'Starfield.exe' -or
    -not [string]::Equals(
        [System.IO.Path]::GetFullPath($gameExecutablePath),
        [System.IO.Path]::GetFullPath((Join-Path $gameRoot 'Starfield.exe')),
        [System.StringComparison]::OrdinalIgnoreCase
    )) {
    Fail-Adapter 'title-screen-game-path-not-fixed'
}

$preexistingReceipt = Test-Path -LiteralPath $completionPath -PathType Leaf
$processObservation = $null
$consumed = $false
$consumedAtUtc = $null
$processExited = $false
$processExitedAtUtc = $null
$xrReleaseObserved = $false
$xrReleased = $false
$xrReleasedAtUtc = $null
$xrReleasePreexisting = $false
$saveLoadedObserved = $false
$saveLoadAttempted = $false
$providerSlotRestored = $false
$providerPreferencePreserved = $false
$completionReceiptSha256 = $null
$completionAttemptId = $null
$terminalSlot = $null

if ($Phase -eq 'prelaunch') {
    if (Get-Process -Name 'Starfield' -ErrorAction SilentlyContinue) { Fail-Adapter 'title-screen-preexisting-game-process' }
    if ($preexistingReceipt) { Fail-Adapter 'title-screen-preexisting-completion-receipt' }
    $providerPreferencePreserved = $true
    $rollbackReady = $true
}
elseif ($Phase -eq 'running') {
    if ($ProcessId -le 0) { Fail-Adapter 'title-screen-process-id-required' }
    $process = Get-Process -Id $ProcessId -ErrorAction SilentlyContinue
    if ($null -eq $process -or $process.ProcessName -ne 'Starfield') { Fail-Adapter 'title-screen-process-identity-invalid' }
    try {
        $actualPath = $process.Path
        $startedAtUtc = $process.StartTime.ToUniversalTime()
    }
    catch { Fail-Adapter 'title-screen-process-identity-unreadable' }
    if (-not [string]::Equals([System.IO.Path]::GetFullPath($actualPath),
        [System.IO.Path]::GetFullPath($gameExecutablePath), [System.StringComparison]::OrdinalIgnoreCase)) {
        Fail-Adapter 'title-screen-process-path-mismatch'
    }
    $actualSha256 = Get-FixedSha256 -Path $actualPath
    if ($actualSha256 -ne ([string](Get-Field $game 'executableSha256')).ToLowerInvariant()) {
        Fail-Adapter 'title-screen-process-digest-mismatch'
    }
    $consumed = $true
    $consumedAtUtc = (Get-Date).ToUniversalTime().ToString('o')
    $processObservation = [ordered]@{
        pid = [int]$process.Id
        createdFileTime = [string]$startedAtUtc.ToFileTimeUtc()
        name = 'Starfield'
        executablePath = [System.IO.Path]::GetFullPath($actualPath)
        executableSha256 = $actualSha256
        startedAtUtc = $startedAtUtc.ToString('o')
    }
    $providerPreferencePreserved = $true
    $rollbackReady = $true
}
else {
    if (-not $preexistingReceipt) { Fail-Adapter 'title-screen-completion-receipt-required' }
    $completion = Read-FixedJson -Path $completionPath
    if ((Get-Field $completion 'schemaVersion') -ne 'stephanos.starfield2vr.title-screen-completion.v1' -or
        (Get-Field $completion 'scope') -ne 'title-screen-only' -or
        (Get-Field $completion 'provider') -ne 'starfield2vr' -or
        (Get-Field $completion 'attemptId') -ne $attemptId -or
        (Get-Field $completion 'processExited') -ne $true -or
        (Get-Field $completion 'xrReleaseObserved') -ne $true -or
        (Get-Field $completion 'xrReleased') -ne $true -or
        (Get-Field $completion 'saveLoadedObserved') -ne $false -or
        (Get-Field $completion 'saveLoadAttempted') -ne $false -or
        (Get-Field $completion 'providerSlotRestored') -ne $true -or
        (Get-Field $completion 'providerPreferencePreserved') -ne $true -or
        (Get-Field $completion 'preexistingReceipt') -eq $true) {
        Fail-Adapter 'title-screen-completion-receipt-invalid'
    }
    if (Get-Process -Name 'Starfield' -ErrorAction SilentlyContinue) { Fail-Adapter 'title-screen-game-still-active' }
    $consumedRecord = Read-FixedJson $consumedPath
    $launchToken = [string](Get-Field $consumedRecord 'launchToken')
    if ((Get-Field $consumedRecord 'schemaVersion') -cne 'stephanos.starfield2vr.title-screen-consumption.v1' -or
        (Get-Field $consumedRecord 'attemptId') -cne $attemptId -or
        (Get-Field $consumedRecord 'admissionSha256') -cne $admissionSha256 -or
        (Get-Field $consumedRecord 'processLaunchFence') -ne $true -or
        (Get-Field $completion 'launchToken') -cne $launchToken -or
        (Get-Field $completion 'transactionId') -cne $txId -or
        $launchToken -cnotmatch '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$') {
        Fail-Adapter 'title-screen-completion-consumption-binding-invalid'
    }
    $exitRoot = Join-Path $vrRoot ('telemetry\openxr-layer\title-' + $launchToken)
    $exitPath = Join-Path $exitRoot 'exit-observation.json'
    $tracePath = Join-Path $exitRoot 'observer.jsonl'
    if (-not (Test-Path -LiteralPath $exitRoot -PathType Container) -or
        -not (Get-Acl -LiteralPath $exitRoot).AreAccessRulesProtected) { Fail-Adapter 'title-screen-exit-proof-not-private' }
    foreach ($proofItem in @($exitRoot,$exitPath,$tracePath)) {
        $info = Get-Item -LiteralPath $proofItem -Force -ErrorAction SilentlyContinue
        if (-not $info -or ($info.Attributes -band [IO.FileAttributes]::ReparsePoint)) { Fail-Adapter 'title-screen-exit-proof-file-invalid' }
    }
    $nativeExit = Read-FixedJson $exitPath
    $process = Get-Field $completion 'process'
    if ((Get-Field $completion 'exitObservationSha256') -cne (Get-FixedSha256 $exitPath) -or
        (Get-Field $nativeExit 'traceSha256') -cne (Get-FixedSha256 $tracePath) -or
        (Get-Field $nativeExit 'state') -cne 'ELIGIBLE_EXACT_RESTORE_ONLY' -or
        (Get-Field $nativeExit 'transactionId') -cne $txId -or
        (Get-Field $nativeExit 'admissionSha256') -cne $admissionSha256 -or
        (Get-Field $nativeExit 'attemptId') -cne $attemptId -or
        (Get-Field $nativeExit 'launchToken') -cne $launchToken -or
        (Get-Field $nativeExit 'pid') -ne (Get-Field $process 'pid') -or
        (Get-Field $nativeExit 'bornFiletime100ns') -cne (Get-Field $process 'createdFileTime') -or
        (Get-Field $nativeExit 'executableSha256') -cne (Get-Field $game 'executableSha256') -or
        (Get-Field $process 'executableSha256') -cne (Get-Field $game 'executableSha256') -or
        (Get-Field $process 'name') -cne 'Starfield' -or
        (Get-Field $process 'executablePath') -ine $gameExecutablePath -or
        (Get-Field $completion 'consumedAtUtc') -cne (Get-Field $consumedRecord 'consumedAtUtc')) {
        Fail-Adapter 'title-screen-completion-native-exit-binding-invalid'
    }
    try {
        $nativeBirth = [DateTime]::FromFileTimeUtc([long](Get-Field $nativeExit 'bornFiletime100ns'))
        $nativeRelease = [DateTime]::FromFileTimeUtc([long](Get-Field $nativeExit 'xrReleasedFiletime100ns'))
        $nativeStopped = [DateTime]::FromFileTimeUtc([long](Get-Field $nativeExit 'exitFiletime100ns'))
        $launchedAt = [datetimeoffset](Get-Field $process 'startedAtUtc')
        $releaseAt = [datetimeoffset](Get-Field $completion 'xrReleasedAtUtc')
        $exitedAt = [datetimeoffset](Get-Field $completion 'processExitedAtUtc')
        $restoredAt = [datetimeoffset](Get-Field $slotReceipt 'writtenAtUtc')
        $consumedAt = [datetimeoffset](Get-Field $consumedRecord 'consumedAtUtc')
        if ($consumedAt.UtcDateTime -gt $nativeBirth -or $nativeBirth -ne $launchedAt.UtcDateTime -or
            $nativeRelease -ne $releaseAt.UtcDateTime -or $nativeStopped -ne $exitedAt.UtcDateTime -or
            $nativeBirth -gt $nativeRelease -or $nativeRelease -gt $nativeStopped -or
            $nativeStopped -gt $restoredAt.UtcDateTime) { throw 'chronology' }
    }
    catch { Fail-Adapter 'title-screen-completion-chronology-invalid' }
    $previous = Get-Field $slotTransaction 'previous'
    $restoredProvider = [string](Get-Field $slotReceipt 'restoredProvider')
    if ($restoredProvider -cne (Get-Field $previous 'provider') -or $restoredProvider -cnotin @('mutar-openxr','vorpx') -or
        (Get-Field $slotReceipt 'launchAllowed') -ne $false) { Fail-Adapter 'title-screen-rollback-provider-unproven' }
    $journalRows = @(Get-Field $slotTransaction 'files')
    $returnedRows = @(Get-Field $slotReceipt 'files')
    if ($journalRows.Count -ne 2 -or $returnedRows.Count -ne 2) { Fail-Adapter 'title-screen-rollback-files-unproven' }
    $liveRows = @()
    for ($index=0;$index -lt 2;$index++) {
        $role = @('injection-proxy','openxr-loader')[$index]
        $file = Join-Path $gameRoot @('dxgi.dll','openxr_loader.dll')[$index]
        $expectedHash = Get-Field $journalRows[$index] 'beforeSha256'
        if ((Get-Field $journalRows[$index] 'role') -cne $role -or (Get-Field $returnedRows[$index] 'role') -cne $role -or
            (Get-Field $returnedRows[$index] 'targetPath') -ine $file -or (Get-Field $returnedRows[$index] 'sha256') -cne $expectedHash -or
            ($role -ceq 'injection-proxy' -and -not $expectedHash) -or
            ($expectedHash -and $expectedHash -cnotmatch '^[a-f0-9]{64}$')) { Fail-Adapter 'title-screen-rollback-files-unproven' }
        $item = Get-Item -LiteralPath $file -Force -ErrorAction SilentlyContinue
        $observedHash = $null
        if ($item) {
            if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
                Fail-Adapter 'title-screen-rollback-file-untrusted'
            }
            $observedHash = Get-FixedSha256 $file
        }
        if ($observedHash -cne $expectedHash) { Fail-Adapter ('title-screen-rollback-live-hash-mismatch:' + $role) }
        $liveRows += [ordered]@{role=$role;sha256=$observedHash}
    }
    if ((Get-FixedSha256 $providerSlotReceiptPath) -cne $slotDigest) { Fail-Adapter 'title-screen-rollback-journal-concurrent-change' }
    $terminalSlot = [ordered]@{
        transactionId=$txId;previousReceiptSha256=$priorDigest;restoredProvider=$restoredProvider
        journalSha256=$slotDigest; restoredAtUtc=[string](Get-Field $slotReceipt 'writtenAtUtc')
        liveFiles=$liveRows
    }
    # A terminal receipt is expected here; chronological and exact native binding
    # above distinguishes it from a preexisting launch artifact.
    $preexistingReceipt = $false
    $processObservation = Get-Field $completion 'process'
    $consumed = $true
    $consumedAtUtc = [string](Get-Field $completion 'consumedAtUtc')
    $processExited = $true
    $processExitedAtUtc = [string](Get-Field $completion 'processExitedAtUtc')
    $xrReleaseObserved = $true
    $xrReleased = $true
    $xrReleasedAtUtc = [string](Get-Field $completion 'xrReleasedAtUtc')
    $xrReleasePreexisting = $false
    $saveLoadedObserved = $false
    $saveLoadAttempted = $false
    $providerSlotRestored = $true
    $providerPreferencePreserved = $true
    $completionReceiptSha256 = Get-FixedSha256 -Path $completionPath
    $completionAttemptId = $attemptId
    $rollbackReady = $true
}

$observation = [ordered]@{
    saveLoadIsolation = 'blocked'
    steamCloudIsolation = 'blocked'
    providerPreferencePreserved = $providerPreferencePreserved
    rollbackReady = $rollbackReady
    hostBinding = $hostBindingReceipt
    process = $processObservation
}
if ($Phase -eq 'complete') { $observation.terminalSlot = $terminalSlot }
$adapterObservation = [ordered]@{
    schemaVersion = 'stephanos.starfield2vr.title-screen-adapter.v1'
    adapterId = 'windows-starfield2vr-title-screen-process-adapter-v1'
    sourcePath = 'scripts/windows/starfield2vr-title-screen-adapter.ps1'
    sourceSha256 = $sourceSha256
    hostId = $hostId
    sessionId = $sessionId
    scope = 'title-screen-only'
    attemptId = $attemptId
    phase = $Phase
    trust = 'fixed-native-process-adapter'
    preexistingReceipt = $preexistingReceipt
    observedAtUtc = (Get-Date).ToUniversalTime().ToString('o')
    observation = $observation
    observationSha256 = Get-CanonicalSha256 $observation
}
if ($Phase -ne 'prelaunch') {
    $adapterObservation.consumed = $consumed
    $adapterObservation.consumedAtUtc = $consumedAtUtc
    $adapterObservation.consumedAttemptId = $attemptId
}
if ($Phase -eq 'complete') {
    $adapterObservation.processExited = $processExited
    $adapterObservation.processExitedAtUtc = $processExitedAtUtc
    $adapterObservation.xrReleaseObserved = $xrReleaseObserved
    $adapterObservation.xrReleased = $xrReleased
    $adapterObservation.xrReleasedAtUtc = $xrReleasedAtUtc
    $adapterObservation.xrReleasePreexisting = $xrReleasePreexisting
    $adapterObservation.saveLoadedObserved = $saveLoadedObserved
    $adapterObservation.saveLoadAttempted = $saveLoadAttempted
    $adapterObservation.providerSlotRestored = $providerSlotRestored
    $adapterObservation.providerPreferencePreserved = $providerPreferencePreserved
    $adapterObservation.completionReceiptSha256 = $completionReceiptSha256
    $adapterObservation.completionAttemptId = $completionAttemptId
}

[ordered]@{
    ok = $true
    verdict = 'STARFIELD2VR_TITLE_SCREEN_ADAPTER_OBSERVED'
    observation = $adapterObservation
} | ConvertTo-Json -Depth 24 -Compress
