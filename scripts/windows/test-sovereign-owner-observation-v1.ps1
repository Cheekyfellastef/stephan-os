# Source-only native fixtures. Does not install, elevate, run the production
# entry, query foreign processes, clear custody or modify runtime records.
param()
$ErrorActionPreference = 'Stop'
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
$start.RedirectStandardOutput=$true;$start.RedirectStandardError=$true
$child=[Diagnostics.Process]::Start($start)
try {
    $stdout=$child.StandardOutput.ReadToEndAsync();$stderr=$child.StandardError.ReadToEndAsync()
    if(-not $child.WaitForExit(15000)){$child.Kill();[void]$child.WaitForExit(2000);throw 'OWNER_OBSERVATION_NATIVE_FIXTURE_DEADLINE'}
    if(-not $stdout.Wait(1000)-or -not $stderr.Wait(1000)){throw 'OWNER_OBSERVATION_NATIVE_FIXTURE_OUTPUT_UNPROVEN'}
    [Console]::Write($stdout.Result)
    if($child.ExitCode -ne 0){throw 'OWNER_OBSERVATION_NATIVE_FIXTURES_FAILED'}
} finally {$child.Dispose()}
# Run the exact canonical relay against a separate GUI fixture entry. Only the
# protected-entry dependency is replaced inside this disposable test process;
# neither fixture output nor this replacement can be installed/runtime proof.
$projection=[IO.File]::ReadAllText((Join-Path $PSScriptRoot 'sovereign-owner-observation-client-v1.ps1'))
$marker=$projection.IndexOf('if ($SignedExecutorKeeper)',[StringComparison]::Ordinal)
if($marker -lt 0){throw 'OWNER_OBSERVATION_RELAY_PROJECTION_UNPROVEN'}
$fixtureLiteral=$fixture.Replace("'","''")
$override="function script:Open-SovereignOwnerObservationProtectedEntryV1 { return [pscustomobject]@{Helper='$fixtureLiteral';SourceHead='fixture';Pins=[Collections.Generic.List[IDisposable]]::new()} }"+[Environment]::NewLine
$relay=[IO.Path]::Combine($scratch,'canonical-relay-fixture.ps1')
[IO.File]::WriteAllText($relay,$projection.Substring(0,$marker)+$override+$projection.Substring($marker),[Text.UTF8Encoding]::new($false))
$start=[Diagnostics.ProcessStartInfo]::new('C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe',('-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "'+$relay+'" -SignedExecutorKeeper'))
$start.UseShellExecute=$false;$start.CreateNoWindow=$true;$start.RedirectStandardInput=$true;$start.RedirectStandardOutput=$true;$start.RedirectStandardError=$true
$start.EnvironmentVariables.Clear();$start.EnvironmentVariables['SystemRoot']='C:\Windows';$start.EnvironmentVariables['PATH']='C:\Windows\System32'
$child=[Diagnostics.Process]::Start($start)
try {
    $stdout=$child.StandardOutput.ReadToEndAsync();$stderr=$child.StandardError.ReadToEndAsync()
    $child.StandardInput.WriteLine('OBSERVE|1');$child.StandardInput.WriteLine('FINISH|2')
    if(-not $child.WaitForExit(10000)){$child.Kill();[void]$child.WaitForExit(2000);throw 'OWNER_OBSERVATION_GUI_RELAY_DEADLINE'}
    if(-not $stdout.Wait(1000)-or -not $stderr.Wait(1000)-or $child.ExitCode -ne 0 -or $stderr.Result.Length -ne 0 -or
        $stdout.Result.Replace("`r`n","`n") -cne "STEPHANOS_SIGNED_EXECUTOR_V1|READY|fixture`nSTEPHANOS_SIGNED_EXECUTOR_V1|ABSENT|fixture`nSTEPHANOS_SIGNED_EXECUTOR_V1|FINISHED|fixture`n"){throw 'OWNER_OBSERVATION_GUI_RELAY_UNPROVEN'}
    [Console]::WriteLine('OWNER_OBSERVATION_GUI_RELAY_FIXTURE_V1=PASS;exactCanonicalRelay=true;installedAuthentication=false')
} finally {$child.Dispose()}
foreach ($name in @('run-sovereign-commander-hidden.ps1','sovereign-owner-observation-client-v1.ps1')) {
    $tokens=$null; $errors=$null
    [void][Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot $name),[ref]$tokens,[ref]$errors)
    if (@($errors).Count -ne 0) { throw 'OWNER_OBSERVATION_POWERSHELL_PARSE_FAILED' }
}
[Console]::WriteLine('OWNER_OBSERVATION_NATIVE_SOURCE_PROOF_V1=PASS;productionCompile=true;installedProtectedHandshake=UNPROVEN;repairPerformed=false')
