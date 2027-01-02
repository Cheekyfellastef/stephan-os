param([Parameter(Mandatory)][string]$FixtureRoot)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$root=$FixtureRoot
$run='combined-proof'
$provider='mutar-openxr'
$now=[DateTime]::UtcNow
$birth=$now.AddHours(-2)
$sessionStartUtc=$now.AddHours(-1)
$trace=Join-Path $root "vr\telemetry\sessions\$run\openxr-visual.jsonl"
New-Item -ItemType Directory -Force (Split-Path -Parent $trace)|Out-Null
$perf=Join-Path $root 'mock-perf.json'
$producer=Join-Path $PSScriptRoot 'starfield-vr-runtime-metrics-producer.ps1'
$outFile=Join-Path $root 'vr\starfield-vr-runtime-metrics-current.json'
function Must($x,$why){if(-not $x){throw $why}}
function Utc($v){if($v -is [DateTime]){return $v.ToUniversalTime()};return [DateTime]::Parse([string]$v,[Globalization.CultureInfo]::InvariantCulture).ToUniversalTime()}
function Set-Stats([DateTime]$ts) {
 $epoch=([DateTimeOffset]$ts).ToUnixTimeSeconds()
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
"@|Set-Content -LiteralPath $perf -Encoding Ascii
 return [DateTimeOffset]::FromUnixTimeSeconds($epoch).UtcDateTime
}
function Make-Row($event='end_frame',$pidValue=77,$frame=7,$at=$now.AddSeconds(-2)) {
 [ordered]@{event=$event;schemaVersion='stephanos.openxr-visual-telemetry.v1';pid=$pidValue;processBornFiletime100ns=$birth.ToFileTimeUtc().ToString();launchSessionId=$run;gameId='starfield';sessionSerial=1;frame=$frame;witnessUtcFiletime100ns=$at.ToFileTimeUtc().ToString();witnessReturnedQpc='910';result=0;droppedLogRows=0;pixelContentState='UNOBSERVED';eyes=@(@{releaseToEndMs=1.25},@{releaseToEndMs=2.5});projectionViews=2;eyePresentationSkewMs=3;poseDisplayDeltaMs=-2;visualFrameState='rendering';projectionLayers=1;locatedViews=2;shouldRender=1;releaseMissing=$false;releaseReused=$false}|ConvertTo-Json -Depth 5 -Compress
}
function Get-Sample([bool]$bound=$true) {
 $args=@{WorkspaceRoot=$root;LaunchSessionId=$run;Provider=$provider;SessionStartedAtUtc=$sessionStartUtc.ToString('o');PerfLogPath=$perf;Once=$true}
 if($bound){$args.GameProcessId=77;$args.VisualGameId='starfield';$args.VisualProcessBornFiletime100ns=$birth.ToFileTimeUtc().ToString();$args.VisualXrSessionSerial=1}
 & $producer @args
 if(-not(Test-Path -LiteralPath $outFile)){throw 'no isolated producer receipt'}
 return Get-Content -LiteralPath $outFile -Raw|ConvertFrom-Json
}
$source=Set-Stats $now.AddSeconds(-3)
$witness=$now.AddSeconds(-2)
Set-Content -LiteralPath $trace -Value @(Make-Row) -Encoding Ascii
$a=Get-Sample
Must ($a.visualTelemetryAvailable -and $a.visualFrameSerial -eq 7 -and $null -eq $a.applicationFrameTimeMs -and $a.metaWindowRenderP50Ms -eq 10 -and $a.droppedFrames -eq 11) 'combined source separation'
Must ((Utc $a.metaSourceObservedAtUtc) -eq $source -and (Utc $a.visualObservedAtUtc) -eq $witness) 'source clocks lost'
Must ($a.visualLeftReleaseToSubmissionMs -eq 1.25 -and $null -eq $a.leftEyePresentMs -and $null -eq $a.eyePresentationSkewMs -and $null -eq $a.poseAgeMs) 'app submission attributed to headset presentation'
$b=Get-Sample $false
Must (-not $b.visualTelemetryAvailable -and $b.metaWindowRenderP50Ms -eq 10) 'missing identity should refuse visual only'
Set-Content -LiteralPath $trace -Value @((Make-Row),(Make-Row -event 'session_destroyed')) -Encoding Ascii
$c=Get-Sample
Must (-not $c.visualTelemetryAvailable -and (Utc $c.metaSourceObservedAtUtc) -eq $source) 'destroyed session retained, or valid Meta evidence lost'
$null=Set-Stats $now.AddSeconds(200)
Set-Content -LiteralPath $trace -Value @(Make-Row) -Encoding Ascii
$d=Get-Sample
Must ($d.visualTelemetryAvailable -and $null -eq $d.applicationFrameTimeMs -and $null -eq $d.droppedFrames -and $null -eq $d.deliveredCadenceHz) 'future Meta window accepted'
$null=Set-Stats $now.AddHours(-2)
Set-Content -LiteralPath $trace -Value @(Make-Row -pidValue 99) -Encoding Ascii
$e=Get-Sample
Must (-not $e.visualTelemetryAvailable -and $null -eq $e.observedAtUtc -and $null -eq $e.droppedFrames) 'foreign visual and pre-start Meta must be unavailable'
'PASS: composed actual one-shot producer source clocks, attribution, missing identity, destroyed session, future Meta, unavailable packet'

# Exercise the real guard's argument projection without inspecting a live process.
$guardPath = Join-Path $PSScriptRoot 'starfield-vr-performance-mode.ps1'
$tokens = $null
$parseErrors = $null
$guardAst = [System.Management.Automation.Language.Parser]::ParseFile($guardPath,[ref]$tokens,[ref]$parseErrors)
Must ($parseErrors.Count -eq 0) 'guard parse'
$projection = $guardAst.FindAll({param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Get-StarfieldVisualProcessArguments'},$true)
Must ($projection.Count -eq 1) 'unique process projection'
. ([scriptblock]::Create($projection[0].Extent.Text))
$route = [pscustomobject]@{launchSessionId=('a'*32);provider='mutar-openxr'}
$sensor = [pscustomobject]@{schemaVersion='stephanos.vr-telemetry-sensor-contract.v1';ok=$true;gameId='starfield';targetExecutable='Starfield.exe';provider=$route.provider;launchSessionId=$route.launchSessionId}
$game = [pscustomobject]@{Id=77;ProcessName='Starfield';HasExited=$false;StartTime=$birth}
$projected = @(Get-StarfieldVisualProcessArguments $sensor $route $game 77)
Must (($projected -join ' ') -ceq ('-VisualGameId starfield -VisualProcessBornFiletime100ns '+$birth.ToFileTimeUtc().ToString())) 'bind game and birth without inventing session'
Must (@(Get-StarfieldVisualProcessArguments $sensor $route $game 78).Count -eq 0) 'foreign PID'
$game.HasExited=$true
Must (@(Get-StarfieldVisualProcessArguments $sensor $route $game 77).Count -eq 0) 'exited process'
$game.HasExited=$false
$sensor.launchSessionId='foreign'
Must (@(Get-StarfieldVisualProcessArguments $sensor $route $game 77).Count -eq 0) 'foreign run'
