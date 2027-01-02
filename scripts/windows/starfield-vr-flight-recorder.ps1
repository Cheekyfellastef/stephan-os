Set-StrictMode -Version Latest

function Get-StarfieldVrOptionalJson {
    param([string]$Path)
    if (-not $Path -or -not (Test-Path -LiteralPath $Path -PathType Leaf)) { return $null }
    try { return Get-Content -LiteralPath $Path -Raw | ConvertFrom-Json } catch { return $null }
}

function Get-StarfieldVrOptionalProperty {
    param($Object, [string]$Name, $Default = $null)
    if ($null -eq $Object) { return $Default }
    $property = $Object.PSObject.Properties[$Name]
    if ($null -eq $property) { return $Default }
    return ,$property.Value
}

function Test-StarfieldVrPrimitiveScalar {
    param($Value)
    if ($null -eq $Value) { return $false }
    if ($Value -is [string] -or $Value -is [char] -or $Value -is [bool]) { return $true }
    return $Value -is [byte] -or
        $Value -is [sbyte] -or
        $Value -is [int16] -or
        $Value -is [uint16] -or
        $Value -is [int32] -or
        $Value -is [uint32] -or
        $Value -is [int64] -or
        $Value -is [uint64] -or
        $Value -is [single] -or
        $Value -is [double] -or
        $Value -is [decimal]
}

function Get-StarfieldVrOptionalString {
    param($Object, [string]$Name)
    $raw = Get-StarfieldVrOptionalProperty -Object $Object -Name $Name
    if (-not (Test-StarfieldVrPrimitiveScalar -Value $raw) -or -not ($raw -is [string]) -or [string]::IsNullOrWhiteSpace($raw)) { return '' }
    return $raw
}

function Get-StarfieldVrOptionalNumber {
    param($Object, [string]$Name)
    $raw = Get-StarfieldVrOptionalProperty -Object $Object -Name $Name
    if (-not (Test-StarfieldVrPrimitiveScalar -Value $raw) -or [string]::IsNullOrWhiteSpace([string]$raw)) { return $null }
    $parsed = 0.0
    if ([double]::TryParse(
        [string]$raw,
        [System.Globalization.NumberStyles]::Float,
        [System.Globalization.CultureInfo]::InvariantCulture,
        [ref]$parsed
    )) {
        if ([double]::IsNaN($parsed) -or [double]::IsInfinity($parsed)) { return $null }
        return $parsed
    }
    return $null
}

function Get-StarfieldVrBoundedNumber {
    param(
        $Object,
        [string]$Name,
        [double]$Minimum,
        [double]$Maximum
    )
    $value = Get-StarfieldVrOptionalNumber -Object $Object -Name $Name
    if ($null -eq $value) { return $null }
    if ($value -lt $Minimum -or $value -gt $Maximum) { return $null }
    return $value
}

function Get-StarfieldVrSha256Text {
    param([string]$Text)
    $sha = [System.Security.Cryptography.SHA256]::Create()
    try {
        $bytes = [System.Text.Encoding]::UTF8.GetBytes([string]$Text)
        return ([System.BitConverter]::ToString($sha.ComputeHash($bytes))).Replace('-', '').ToLowerInvariant()
    } finally {
        $sha.Dispose()
    }
}

function Get-StarfieldVrConfigurationFingerprint {
    param(
        [string]$Provider,
        [string]$ProfileSha256,
        [string]$SourceHead,
        [string]$GameRoot,
        $AppliedSettings
    )
    $activeOpenXrRuntime = ''
    try {
        $activeOpenXrRuntime = [string](Get-ItemProperty 'HKLM:\SOFTWARE\Khronos\OpenXR\1' -Name ActiveRuntime -ErrorAction Stop).ActiveRuntime
    } catch {}
    $gpu = $null
    try {
        $gpu = Get-CimInstance Win32_VideoController -ErrorAction Stop |
            Where-Object { $_.Name -match '(?i)NVIDIA|GeForce' } |
            Select-Object -First 1
    } catch {}
    $windows = $null
    try { $windows = Get-CimInstance Win32_OperatingSystem -ErrorAction Stop | Select-Object -First 1 } catch {}

    $gameDrive = ''
    try { $gameDrive = [System.IO.Path]::GetPathRoot($GameRoot).TrimEnd('\\') } catch {}
    $identity = [ordered]@{
        provider = [string]$Provider
        profileSha256 = ([string]$ProfileSha256).ToLowerInvariant()
        sourceHead = ([string]$SourceHead).ToLowerInvariant()
        activeOpenXrRuntime = $activeOpenXrRuntime
        gpuName = if ($gpu) { [string]$gpu.Name } else { '' }
        gpuDriverVersion = if ($gpu) { [string]$gpu.DriverVersion } else { '' }
        windowsBuild = if ($windows) { [string]$windows.BuildNumber } else { '' }
        gameDrive = $gameDrive
        appliedSettings = $AppliedSettings
    }
    $canonical = $identity | ConvertTo-Json -Depth 8 -Compress
    return [pscustomobject]@{
        schemaVersion = 'stephanos.starfield-vr-configuration-fingerprint.v1'
        sha256 = Get-StarfieldVrSha256Text -Text $canonical
        identity = $identity
    }
}

function Get-StarfieldVrUtcTimestamp {
    param($Value)
    if ($Value -is [DateTimeOffset]) { return $Value.UtcDateTime }
    if ($Value -is [DateTime] -and $Value.Kind -ne [DateTimeKind]::Unspecified) { return $Value.ToUniversalTime() }
    if ($Value -isnot [string] -or $Value -notmatch '[Tt].*(?:[Zz]|[+\-]\d{2}:\d{2})$') { return $null }
    try { return [DateTimeOffset]::Parse($Value, [Globalization.CultureInfo]::InvariantCulture).UtcDateTime } catch { return $null }
}

# Per-recorder high-water mark; callers must use an isolated mark for each launch/provider.
function Get-StarfieldVrNewMetaWindowUtc {
    param([string]$WindowObservedAtUtc, $LastCountedUtc)
    if (-not $WindowObservedAtUtc) { return $null }
    $utc = Get-StarfieldVrUtcTimestamp -Value $WindowObservedAtUtc
    if (-not $utc) { return $null }
    if ($LastCountedUtc -and $utc -le $LastCountedUtc) { return $null }
    return $utc
}

function Get-StarfieldVrMetaWindowTimingSummary {
    param([object[]]$Rows)
    $medians = @($Rows | Where-Object { $null -ne $_.metaWindowRenderP50Ms } | ForEach-Object { [double]$_.metaWindowRenderP50Ms })
    return [ordered]@{
        metaRenderWindowTimingBasis = if ($medians.Count) { 'META_XRS_WINDOW_MEDIANS_NOT_POOLED_FRAMES' } else { '' }
        metaRenderWindowCount = $medians.Count
        avgMetaRenderWindowMedianMs = if ($medians.Count) { [math]::Round(($medians | Measure-Object -Average).Average, 2) } else { $null }
        p95MetaRenderWindowMedianMs = Get-StarfieldVrPercentile -Values $medians -Percentile 95
    }
}

function Get-StarfieldVrRuntimeMetricSample {
    param(
        [string]$WorkspaceRoot,
        [string]$LaunchSessionId,
        [string]$Provider,
        [int]$MaxAgeSeconds = 15,
        [int]$MaxFutureSkewSeconds = 5
    )
    if ([string]::IsNullOrWhiteSpace($WorkspaceRoot)) {
        return [pscustomobject]@{ available = $false; reason = 'RUNTIME_METRICS_WORKSPACE_ROOT_MISSING'; path = '' }
    }
    $path = Join-Path $WorkspaceRoot 'vr\starfield-vr-runtime-metrics-current.json'
    if ([string]::IsNullOrWhiteSpace($LaunchSessionId) -or [string]::IsNullOrWhiteSpace($Provider)) {
        return [pscustomobject]@{ available = $false; reason = 'RUNTIME_METRICS_EXPECTED_IDENTITY_MISSING'; path = $path }
    }
    $payload = Get-StarfieldVrOptionalJson -Path $path
    if (-not $payload) {
        return [pscustomobject]@{ available = $false; reason = 'RUNTIME_METRICS_SOURCE_MISSING'; path = $path }
    }
    $observedAtRaw = Get-StarfieldVrOptionalProperty -Object $payload -Name 'envelopeObservedAtUtc'
    if (-not $observedAtRaw) { $observedAtRaw = Get-StarfieldVrOptionalProperty -Object $payload -Name 'observedAtUtc' }
    $observedAt = Get-StarfieldVrUtcTimestamp -Value $observedAtRaw
    if (-not $observedAt) {
        return [pscustomobject]@{ available = $false; reason = 'RUNTIME_METRICS_SOURCE_STALE'; path = $path }
    }
    $ageSeconds = ((Get-Date).ToUniversalTime() - $observedAt).TotalSeconds
    if ($ageSeconds -lt -[Math]::Max(0, $MaxFutureSkewSeconds)) {
        return [pscustomobject]@{ available = $false; reason = 'RUNTIME_METRICS_SOURCE_FUTURE'; path = $path }
    }
    if ($ageSeconds -gt [Math]::Max(1, $MaxAgeSeconds)) {
        return [pscustomobject]@{ available = $false; reason = 'RUNTIME_METRICS_SOURCE_STALE'; path = $path }
    }
    $payloadLaunch = Get-StarfieldVrOptionalString -Object $payload -Name 'launchSessionId'
    $payloadProvider = Get-StarfieldVrOptionalString -Object $payload -Name 'provider'
    if ([string]::IsNullOrWhiteSpace($payloadLaunch) -or [string]::IsNullOrWhiteSpace($payloadProvider)) {
        return [pscustomobject]@{ available = $false; reason = 'RUNTIME_METRICS_PAYLOAD_IDENTITY_MISSING'; path = $path }
    }
    if (-not [string]::Equals($payloadLaunch, $LaunchSessionId, [StringComparison]::Ordinal)) {
        return [pscustomobject]@{ available = $false; reason = 'RUNTIME_METRICS_LAUNCH_IDENTITY_MISMATCH'; path = $path }
    }
    if (-not [string]::Equals($payloadProvider, $Provider, [StringComparison]::Ordinal)) {
        return [pscustomobject]@{ available = $false; reason = 'RUNTIME_METRICS_PROVIDER_IDENTITY_MISMATCH'; path = $path }
    }
    $isMeta = (Get-StarfieldVrOptionalString -Object $payload -Name 'source') -ceq 'META_OCULUS_PERFLOG_XRS_STATS'
    $metaAt = $null
    if ($isMeta) {
        $metaAt = Get-StarfieldVrUtcTimestamp -Value (Get-StarfieldVrOptionalProperty -Object $payload -Name 'metaSourceObservedAtUtc')
    }
    $metaAge = if ($metaAt) { ((Get-Date).ToUniversalTime() - $metaAt).TotalSeconds } else { $null }
    $metaPresent = $metaAt -and $metaAge -ge -[Math]::Max(0, $MaxFutureSkewSeconds) -and $metaAge -le [Math]::Max(1, $MaxAgeSeconds)
    $frameFields = if (-not $isMeta -or $metaPresent) { $payload } else { [pscustomobject]@{} }
    $individualFrameFields = if ($isMeta) { [pscustomobject]@{} } else { $payload }
    return [pscustomobject]@{
        available = $true
        reason = 'RUNTIME_METRICS_SOURCE_CURRENT'
        path = $path
        observedAtUtc = Get-StarfieldVrOptionalString -Object $payload -Name 'observedAtUtc'
        metaWindowObservedAtUtc = if ($metaPresent) { $metaAt.ToString('o') } else { '' }
        metaWindowRenderP50Ms = if ($metaPresent) { Get-StarfieldVrBoundedNumber -Object $payload -Name 'metaWindowRenderP50Ms' -Minimum 0.01 -Maximum 60000 } else { $null }
        applicationFrameTimeMs = Get-StarfieldVrBoundedNumber -Object $individualFrameFields -Name 'applicationFrameTimeMs' -Minimum 0.01 -Maximum 60000
        deliveredCadenceHz = Get-StarfieldVrBoundedNumber -Object $frameFields -Name 'deliveredCadenceHz' -Minimum 0.01 -Maximum 1000
        headsetRefreshRateHz = Get-StarfieldVrBoundedNumber -Object $frameFields -Name 'headsetRefreshRateHz' -Minimum 0.01 -Maximum 1000
        droppedFrames = Get-StarfieldVrBoundedNumber -Object $frameFields -Name 'droppedFrames' -Minimum 0 -Maximum 1000000000
        reprojectionState = Get-StarfieldVrOptionalString -Object $frameFields -Name 'reprojectionState'
        aswState = Get-StarfieldVrOptionalString -Object $frameFields -Name 'aswState'
        encodeLatencyMs = Get-StarfieldVrBoundedNumber -Object $frameFields -Name 'encodeLatencyMs' -Minimum 0 -Maximum 60000
        networkLatencyMs = Get-StarfieldVrBoundedNumber -Object $frameFields -Name 'networkLatencyMs' -Minimum 0 -Maximum 60000
        decodeLatencyMs = Get-StarfieldVrBoundedNumber -Object $frameFields -Name 'decodeLatencyMs' -Minimum 0 -Maximum 60000
        airLinkBitrateMbps = Get-StarfieldVrBoundedNumber -Object $frameFields -Name 'airLinkBitrateMbps' -Minimum 0 -Maximum 100000
        packetLossPct = Get-StarfieldVrBoundedNumber -Object $frameFields -Name 'packetLossPct' -Minimum 0 -Maximum 100
        jitterMs = Get-StarfieldVrBoundedNumber -Object $frameFields -Name 'jitterMs' -Minimum 0 -Maximum 60000
        openXrRenderWidth = Get-StarfieldVrBoundedNumber -Object $frameFields -Name 'openXrRenderWidth' -Minimum 1 -Maximum 32768
        openXrRenderHeight = Get-StarfieldVrBoundedNumber -Object $frameFields -Name 'openXrRenderHeight' -Minimum 1 -Maximum 32768
        renderScalePct = Get-StarfieldVrBoundedNumber -Object $frameFields -Name 'renderScalePct' -Minimum 1 -Maximum 1000
        leftEyePresentMs = Get-StarfieldVrBoundedNumber -Object $payload -Name 'leftEyePresentMs' -Minimum 0 -Maximum 60000
        rightEyePresentMs = Get-StarfieldVrBoundedNumber -Object $payload -Name 'rightEyePresentMs' -Minimum 0 -Maximum 60000
        eyePresentationSkewMs = Get-StarfieldVrBoundedNumber -Object $payload -Name 'eyePresentationSkewMs' -Minimum 0 -Maximum 60000
        poseAgeMs = Get-StarfieldVrBoundedNumber -Object $payload -Name 'poseAgeMs' -Minimum 0 -Maximum 60000
        stereoMode = Get-StarfieldVrOptionalString -Object $payload -Name 'stereoMode'
        visualTelemetryAvailable = [bool](Get-StarfieldVrOptionalProperty -Object $payload -Name 'visualTelemetryAvailable' -Default $false)
        visualFrameSerial = Get-StarfieldVrBoundedNumber -Object $payload -Name 'visualFrameSerial' -Minimum 0 -Maximum 1000000000000
        visualFrameState = Get-StarfieldVrOptionalString -Object $payload -Name 'visualFrameState'
        visualProjectionLayers = Get-StarfieldVrBoundedNumber -Object $payload -Name 'visualProjectionLayers' -Minimum 0 -Maximum 64
        visualProjectionViews = Get-StarfieldVrBoundedNumber -Object $payload -Name 'visualProjectionViews' -Minimum 0 -Maximum 16
        visualLocatedViews = Get-StarfieldVrBoundedNumber -Object $payload -Name 'visualLocatedViews' -Minimum 0 -Maximum 16
        visualShouldRender = [bool](Get-StarfieldVrOptionalProperty -Object $payload -Name 'visualShouldRender' -Default $false)
        visualReleaseMissing = [bool](Get-StarfieldVrOptionalProperty -Object $payload -Name 'visualReleaseMissing' -Default $false)
        visualReleaseReused = [bool](Get-StarfieldVrOptionalProperty -Object $payload -Name 'visualReleaseReused' -Default $false)
        visualEndFrameResult = Get-StarfieldVrOptionalNumber -Object $payload -Name 'visualEndFrameResult'
        visualPredictionDeltaMs = Get-StarfieldVrOptionalNumber -Object $payload -Name 'visualPredictionDeltaMs'
        visualPoseDisplayDeltaMs = Get-StarfieldVrOptionalNumber -Object $payload -Name 'visualPoseDisplayDeltaMs'
        visualPixelContentState = Get-StarfieldVrOptionalString -Object $payload -Name 'visualPixelContentState'
        operatorMarkerCount = Get-StarfieldVrBoundedNumber -Object $payload -Name 'operatorMarkerCount' -Minimum 0 -Maximum 1000000
        lastOperatorMarkerAtUtc = Get-StarfieldVrOptionalString -Object $payload -Name 'lastOperatorMarkerAtUtc'
        lastOperatorMarkerSource = Get-StarfieldVrOptionalString -Object $payload -Name 'lastOperatorMarkerSource'
        providerTelemetryAvailable = [bool](Get-StarfieldVrOptionalProperty -Object $payload -Name 'providerTelemetryAvailable' -Default $false)
        aerTelemetryEvent = Get-StarfieldVrOptionalString -Object $payload -Name 'aerTelemetryEvent'
        aerSequenceFaultCount = Get-StarfieldVrBoundedNumber -Object $payload -Name 'aerSequenceFaultCount' -Minimum 0 -Maximum 1000000000
        aerPrevPresenterFrame = Get-StarfieldVrOptionalNumber -Object $payload -Name 'aerPrevPresenterFrame'
        aerCurrentPresenterFrame = Get-StarfieldVrOptionalNumber -Object $payload -Name 'aerCurrentPresenterFrame'
        aerPresenterDelta = Get-StarfieldVrOptionalNumber -Object $payload -Name 'aerPresenterDelta'
        aerPrevParity = Get-StarfieldVrOptionalNumber -Object $payload -Name 'aerPrevParity'
        aerCurrentParity = Get-StarfieldVrOptionalNumber -Object $payload -Name 'aerCurrentParity'
        aerEngineFrame = Get-StarfieldVrOptionalNumber -Object $payload -Name 'aerEngineFrame'
        aerRenderFrame = Get-StarfieldVrOptionalNumber -Object $payload -Name 'aerRenderFrame'
        aerPresenterFrame = Get-StarfieldVrOptionalNumber -Object $payload -Name 'aerPresenterFrame'
        aerRenderLoopFrame = Get-StarfieldVrOptionalNumber -Object $payload -Name 'aerRenderLoopFrame'
    }
}

function Get-StarfieldVrControllerSample {
    param([int]$GameProcessId = 0)
    $devices = @()
    try {
        $devices = @(Get-CimInstance Win32_PnPEntity -ErrorAction Stop |
            Where-Object {
                ([string]$_.Name -match '(?i)xbox|controller|gamepad') -and
                ([string]$_.PNPClass -match '(?i)HIDClass|USB|XnaComposite|XboxComposite')
            })
    } catch {}
    $problem = @($devices | Where-Object { $null -ne $_.ConfigManagerErrorCode -and [int]$_.ConfigManagerErrorCode -ne 0 })
    $xinputLoaded = $false
    if ($GameProcessId -gt 0) {
        try {
            $process = Get-Process -Id $GameProcessId -ErrorAction Stop
            $xinputLoaded = $null -ne ($process.Modules | Where-Object {
                $_.ModuleName -match '(?i)^xinput.*\.dll$'
            } | Select-Object -First 1)
        } catch {}
    }
    return [pscustomobject]@{
        controllerDeviceCount = $devices.Count
        controllerProblemCount = $problem.Count
        controllerHealthy = [bool]($devices.Count -gt 0 -and $problem.Count -eq 0)
        xinputModuleLoaded = [bool]$xinputLoaded
    }
}

function Get-StarfieldVrCrashFingerprint {
    param([string]$Message)
    $flat = ([string]$Message -replace '\s+', ' ').Trim()
    $module = ''
    $code = ''
    $offset = ''
    $m = [regex]::Match($flat, '(?i)Faulting module name:\s*([^,]+)')
    if ($m.Success) { $module = $m.Groups[1].Value.Trim() }
    $m = [regex]::Match($flat, '(?i)Exception code:\s*([^, ]+)')
    if ($m.Success) { $code = $m.Groups[1].Value.Trim() }
    $m = [regex]::Match($flat, '(?i)Fault offset:\s*([^, ]+)')
    if ($m.Success) { $offset = $m.Groups[1].Value.Trim() }
    $key = ('Starfield.exe|{0}|{1}|{2}' -f $module.ToLowerInvariant(), $code.ToLowerInvariant(), $offset.ToLowerInvariant())
    return [pscustomobject]@{
        key = $key
        sha256 = Get-StarfieldVrSha256Text -Text $key
        module = $module
        exceptionCode = $code
        faultOffset = $offset
    }
}

function Get-StarfieldVrPercentile {
    param([double[]]$Values, [double]$Percentile)
    $items = @($Values | Sort-Object)
    if ($items.Count -eq 0) { return $null }
    $p = [Math]::Min(100.0, [Math]::Max(0.0, $Percentile))
    $index = [Math]::Ceiling(($p / 100.0) * $items.Count) - 1
    $index = [Math]::Min($items.Count - 1, [Math]::Max(0, [int]$index))
    return [math]::Round([double]$items[$index], 2)
}

function Get-StarfieldVrTelemetryCompleteness {
    param([object[]]$Samples, $Summary = $null)
    $rows = @($Samples)
    $has = {
        param([string]$Name)
        return $null -ne ($rows | Where-Object {
            $p = $_.PSObject.Properties[$Name]
            $p -and $null -ne $p.Value -and [string]$p.Value -ne ''
        } | Select-Object -First 1)
    }
    $result = [ordered]@{
        pcResource = [bool](& $has 'gpuUtilPct')
        storage = [bool](& $has 'gameDriveFreePct')
        frameTiming = [bool](& $has 'applicationFrameTimeMs')
        deliveredCadence = [bool](& $has 'deliveredCadenceHz')
        headsetRefresh = [bool](& $has 'headsetRefreshRateHz')
        reprojection = [bool](& $has 'reprojectionState')
        airLinkLatencyChain = [bool]((& $has 'encodeLatencyMs') -and (& $has 'networkLatencyMs') -and (& $has 'decodeLatencyMs'))
        airLinkNetworkQuality = [bool]((& $has 'airLinkBitrateMbps') -and (& $has 'packetLossPct') -and (& $has 'jitterMs'))
        stereoEyeTiming = [bool]((& $has 'leftEyePresentMs') -and (& $has 'rightEyePresentMs'))
        poseTiming = [bool](& $has 'poseAgeMs')
        openXrVisualSubmission = [bool](& $has 'visualFrameSerial')
        visualFaultMarkerCapability = $false
        controller = [bool](& $has 'controllerDeviceCount')
        audioLifecycle = [bool]($null -ne $Summary)
        configurationFingerprint = $false
        physicalAcceptance = $false
    }
    if ($Summary -and $Summary.PSObject.Properties['configurationFingerprint']) {
        $result.configurationFingerprint = [bool]([string]$Summary.configurationFingerprint.sha256)
    }
    if ($Summary -and $Summary.PSObject.Properties['visualTelemetry'] -and $Summary.visualTelemetry) {
        try { $result.visualFaultMarkerCapability = [bool]$Summary.visualTelemetry.capabilities.operatorFaultMarkers } catch {}
    }
    $missing = @($result.Keys | Where-Object { $_ -ne 'physicalAcceptance' -and -not [bool]$result[$_] })
    return [pscustomobject]@{
        schemaVersion = 'stephanos.starfield-vr-telemetry-completeness.v1'
        captured = $result
        missing = @($missing)
        physicalAcceptance = 'REQUIRES_OPERATOR_HEADSET_EVIDENCE'
        completeForMachineDiagnosis = [bool]($missing.Count -eq 0)
    }
}
