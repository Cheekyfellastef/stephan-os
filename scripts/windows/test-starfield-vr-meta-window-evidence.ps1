param([Parameter(Mandatory)][string]$FixtureRoot)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'starfield-vr-flight-recorder.ps1')
function Assert-Truth([bool]$Condition, [string]$Description) { if (-not $Condition) { throw $Description } }
$propertyFixture = [pscustomobject]@{ scalar = 'fixture'; list = @('a', 'b') }
$scalar = Get-StarfieldVrOptionalProperty -Object $propertyFixture -Name 'scalar'
$list = Get-StarfieldVrOptionalProperty -Object $propertyFixture -Name 'list'
Assert-Truth ($scalar -is [string] -and $scalar -ceq 'fixture') 'optional scalar was emitted as a wrapped object'
Assert-Truth ($list -is [array] -and $list.Count -eq 2 -and $list[1] -ceq 'b') 'optional array was formatted or fell apart'
$fixtureNow = [datetime]'2026-12-20T21:00:00Z'
function Get-Date { return $fixtureNow }
$run = 'fixture-launch'
$provider = 'mutar-openxr'
$visualProcessBirth = [DateTime]::UtcNow.AddHours(-2).ToFileTimeUtc().ToString()
$perf = Join-Path $FixtureRoot 'mock-stats.json'
$trace = Join-Path $FixtureRoot "vr/telemetry/sessions/$run/openxr-visual.jsonl"
New-Item -ItemType Directory -Force (Split-Path -Parent $trace) | Out-Null
function Set-Stats([datetime]$Timestamp) {
    $epoch = ([DateTimeOffset]$Timestamp.ToUniversalTime()).ToUnixTimeSeconds()
    @"
[{
"event":"oculus_pc_xrs_stats_event",
"timestamp_epoch":$epoch,
"collection_duration_seconds":60,
"num_pc_presented_frames":5400,
"render_duration_seconds_p50":0.010,
"render_duration_seconds_p95":0.050,
"lost_pc_presented_frames":11,
"fps":90
}]
"@ | Set-Content -LiteralPath $perf
}
function Set-Visual([int]$Frame) {
    # Visual observations retain their own genuine fixture clock and qualified identity.
    @{event='end_frame';schemaVersion='stephanos.openxr-visual-telemetry.v1';launchSessionId=$run;gameId='starfield';pid=77;processBornFiletime100ns=$visualProcessBirth;sessionSerial=1;witnessUtcFiletime100ns=[DateTime]::UtcNow.AddSeconds(-1).ToFileTimeUtc().ToString();witnessReturnedQpc=([long]($Frame+100)).ToString();droppedLogRows=0;frame=$Frame;eyes=@();visualFrameState='SUBMISSION_PRESENT_PIXELS_UNOBSERVED';projectionLayers=1;projectionViews=2;locatedViews=2;shouldRender=1;releaseMissing=$false;releaseReused=$false;result=0;pixelContentState='UNOBSERVED'} |
        ConvertTo-Json -Compress | Set-Content -LiteralPath $trace
}
function Invoke-ProducerFixture {
    & (Join-Path $PSScriptRoot 'starfield-vr-runtime-metrics-producer.ps1') -WorkspaceRoot $FixtureRoot -LaunchSessionId $run -Provider $provider -SessionStartedAtUtc '2026-12-20T20:00:00Z' -PerfLogPath $perf -GameProcessId 77 -VisualGameId starfield -VisualProcessBornFiletime100ns $visualProcessBirth -VisualXrSessionSerial 1 -Once
    return Get-StarfieldVrRuntimeMetricSample -WorkspaceRoot $FixtureRoot -LaunchSessionId $run -Provider $provider -MaxAgeSeconds 75
}
$sourceTime = $fixtureNow.AddSeconds(-1)
Set-Stats $sourceTime; Set-Visual 1
$a = Invoke-ProducerFixture
Assert-Truth ($a.available -and $a.visualFrameSerial -eq 1 -and $a.metaWindowRenderP50Ms -eq 10 -and $a.droppedFrames -eq 11 -and $null -eq $a.applicationFrameTimeMs) 'fresh window must retain source-specific timing only'
$lastSeen = Get-StarfieldVrNewMetaWindowUtc -WindowObservedAtUtc $a.metaWindowObservedAtUtc
Assert-Truth ($lastSeen -eq $sourceTime.ToUniversalTime()) 'exact source clock was replaced'
$fixtureNow = $fixtureNow.AddSeconds(15)
Set-Visual 2
$b = Invoke-ProducerFixture
Assert-Truth ($b.visualFrameSerial -eq 2 -and $b.metaWindowObservedAtUtc -ceq $a.metaWindowObservedAtUtc) 'visual frame must update independently of Meta source'
Assert-Truth ($null -eq (Get-StarfieldVrNewMetaWindowUtc -WindowObservedAtUtc $b.metaWindowObservedAtUtc -LastCountedUtc $lastSeen)) 'repeat counted'
$fixtureNow = $fixtureNow.AddSeconds(70)
Set-Visual 3
$c = Invoke-ProducerFixture
Assert-Truth ($c.available -and $c.visualFrameSerial -eq 3 -and -not $c.metaWindowObservedAtUtc -and $null -eq $c.droppedFrames -and $null -eq $c.deliveredCadenceHz -and $null -eq $c.headsetRefreshRateHz) 'stale Meta revived by current visual frame'
$foreign = Get-StarfieldVrRuntimeMetricSample -WorkspaceRoot $FixtureRoot -LaunchSessionId 'different-launch' -Provider $provider
Assert-Truth (-not $foreign.available -and $foreign.reason -ceq 'RUNTIME_METRICS_LAUNCH_IDENTITY_MISMATCH') 'foreign launch accepted'
Set-Stats ($fixtureNow.AddSeconds(100)); Set-Visual 4
$d = Invoke-ProducerFixture
Assert-Truth ($d.available -and $d.visualFrameSerial -eq 4 -and -not $d.metaWindowObservedAtUtc) 'future window accepted'
Set-Stats ([datetime]'2026-12-20T19:59:59Z'); Set-Visual 5
$e = Invoke-ProducerFixture
Assert-Truth ($e.available -and $e.visualFrameSerial -eq 5 -and -not $e.metaWindowObservedAtUtc) 'pre-launch window accepted'
$pooled = @()
$rows = @()
$lastSeen = $null
for ($index=0; $index -lt 20; $index+=1) {
    $frames = @(10) * 90 + @(50) * 10
    $pooled += $frames
    $windowMedian = Get-StarfieldVrPercentile -Values $frames -Percentile 50
    $windowUtc = $sourceTime.AddSeconds(60 * $index).ToString('o')
    for ($poll=0; $poll -lt 4; $poll+=1) {
        $candidate = Get-StarfieldVrNewMetaWindowUtc -WindowObservedAtUtc $windowUtc -LastCountedUtc $lastSeen
        if ($candidate) {
            $lastSeen = $candidate; $rows += [pscustomobject]@{metaWindowRenderP50Ms=$windowMedian}
        }
    }
}
$aggregate = Get-StarfieldVrMetaWindowTimingSummary -Rows $rows
Assert-Truth ($aggregate.metaRenderWindowCount -eq 20 -and $aggregate.metaRenderWindowTimingBasis -ceq 'META_XRS_WINDOW_MEDIANS_NOT_POOLED_FRAMES' -and $aggregate.p95MetaRenderWindowMedianMs -eq 10 -and (Get-StarfieldVrPercentile -Values $pooled -Percentile 95) -eq 50 -and -not $aggregate.Contains('p95ApplicationFrameTimeMs')) 'window median incorrectly labelled as pooled frame result'
Assert-Truth ($null -eq (Get-StarfieldVrNewMetaWindowUtc -WindowObservedAtUtc ($sourceTime.ToString('o')) -LastCountedUtc $lastSeen)) 'backdated replay counted'
# Evaluate the actual finalization expression, not a look-alike fixture call.
$modePath = Join-Path $PSScriptRoot 'starfield-vr-performance-mode.ps1'
$parseTokens = $null
$parseErrors = $null
$modeAst = [System.Management.Automation.Language.Parser]::ParseFile($modePath, [ref]$parseTokens, [ref]$parseErrors)
Assert-Truth (-not $parseErrors.Count) 'production recorder has parser errors'
$summaryAssignments = @($modeAst.FindAll({
    param($Node)
    $Node -is [System.Management.Automation.Language.AssignmentStatementAst] -and
        $Node.Left.Extent.Text -ceq '$metaWindowTiming'
}, $true))
Assert-Truth ($summaryAssignments.Count -eq 1) 'expected one production meta-window summary assignment'
$productionAssignment = [scriptblock]::Create($summaryAssignments[0].Extent.Text)
$samples = New-Object System.Collections.Generic.List[object]
. $productionAssignment
Assert-Truth ($metaWindowTiming.metaRenderWindowCount -eq 0) 'empty production sample list cannot finalize'
$samples.Add([pscustomobject]@{metaWindowRenderP50Ms=10})
$samples.Add([pscustomobject]@{metaWindowRenderP50Ms=20})
. $productionAssignment
Assert-Truth ($metaWindowTiming.metaRenderWindowCount -eq 2 -and $metaWindowTiming.avgMetaRenderWindowMedianMs -eq 15) 'populated production sample list cannot finalize'
'PASS 13 production fixture assertions'
