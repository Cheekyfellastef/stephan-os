# Managed census-budget source stage only. Does not install, elevate, run the
# production entry, query foreign processes, clear custody or modify runtime records.
param([switch]$CensusBudgetOnly)
$ErrorActionPreference = 'Stop'
# The original full native/relay fixture requires a separately qualified complete closure.
if(-not $CensusBudgetOnly){throw 'OWNER_OBSERVATION_MANAGED_SOURCE_STAGE_REQUIRES_CENSUS_BUDGET_ONLY'}
$sourceRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$scratch = Join-Path ([IO.Path]::GetTempPath()) ('stephanos-owner-observer-native-' + [Guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($scratch)
$framework = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319'
$compiler = Join-Path $framework 'csc.exe'
$units = @('SovereignOwnerObservationNativeV1.cs','SovereignOwnerObservationIdentityV1.cs','SovereignOwnerObservationPipeV1.cs') |
    ForEach-Object { Join-Path $PSScriptRoot $_ }
$references = @('mscorlib.dll','System.dll','System.Core.dll','System.Web.Extensions.dll') |
    ForEach-Object { '/reference:' + (Join-Path $framework $_) }
$common = @('/nologo','/noconfig','/nostdlib+','/target:winexe','/optimize+','/warnaserror+') + $references
$production = Join-Path $scratch 'observer-production-compile.exe'
& $compiler @common '/main:Stephanos.Sovereign.OwnerObservation.OwnerObservationEntryV1' ('/out:'+$production) @units
if ($LASTEXITCODE -ne 0) { throw 'OWNER_OBSERVATION_PRODUCTION_COMPILE_FAILED' }
$fixture = Join-Path $scratch 'observer-native-fixtures.exe'
& $compiler @common '/main:Stephanos.Sovereign.OwnerObservation.OwnerObservationNativeFixturesV1' ('/out:'+$fixture) @units (Join-Path $PSScriptRoot 'fixtures\OwnerObservationNativeFixturesV1.cs')
if ($LASTEXITCODE -ne 0) { throw 'OWNER_OBSERVATION_FIXTURE_COMPILE_FAILED' }
$start=[Diagnostics.ProcessStartInfo]::new($fixture);$start.UseShellExecute=$false;$start.CreateNoWindow=$true
$start.Arguments='--fixture-census-budget-only'
$start.RedirectStandardOutput=$true;$start.RedirectStandardError=$true
$child=[Diagnostics.Process]::Start($start)
try {
    $stdout=$child.StandardOutput.ReadToEndAsync();$stderr=$child.StandardError.ReadToEndAsync()
    if(-not $child.WaitForExit(15000)){$child.Kill();[void]$child.WaitForExit(2000);throw 'OWNER_OBSERVATION_NATIVE_FIXTURE_DEADLINE'}
    if(-not $stdout.Wait(1000)-or -not $stderr.Wait(1000)){throw 'OWNER_OBSERVATION_NATIVE_FIXTURE_OUTPUT_UNPROVEN'}
    [Console]::Write($stdout.Result)
    if($child.ExitCode -ne 0){throw 'OWNER_OBSERVATION_NATIVE_FIXTURES_FAILED'}
    if($stderr.Result.Length -ne 0 -or $stdout.Result.Trim() -cne 'OWNER_OBSERVATION_CENSUS_BUDGET_FIXTURE_V2=PASS;assertions=15;nativeCensusExercised=false;installedQualification=false;runtimeMutation=false'){throw 'OWNER_OBSERVATION_CENSUS_BUDGET_FIXTURE_UNPROVEN'}
    # The production image was compiled only. The original full native and relay suite is not exercised here.
    [Console]::WriteLine('OWNER_OBSERVATION_MANAGED_BUDGET_SOURCE_PROOF_V2=PASS;productionCompile=true;nativeCensusExercised=false;fullNativeFixtureExercised=false;installedProtectedHandshake=UNPROVEN;repairPerformed=false')
} finally {$child.Dispose()}
