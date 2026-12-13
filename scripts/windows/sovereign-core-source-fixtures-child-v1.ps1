# Fixed TEST_ONLY recipe. The launcher must create a genuinely normal PRIMARY
# process; this script also measures SELF. No flag or receipt can grant a token.
param([Parameter(Mandatory=$true)][string]$NodeImage)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
if($env:PATHEXT-cnotin@('.EXE','.EXE;.CPL')){throw 'CI_NATIVE_DISPATCH_ENV_UNPROVEN'}
$env:PATHEXT='.EXE'
$assembly=[AppDomain]::CurrentDomain.DefineDynamicAssembly([Reflection.AssemblyName]::new('SourceFixturePrimaryProbe_'+[Guid]::NewGuid().ToString('N')),[Reflection.Emit.AssemblyBuilderAccess]::Run)
$type=$assembly.DefineDynamicModule('Native').DefineType('PrimaryProbe','Public,Abstract,Sealed')
foreach($row in @(@('GetCurrentProcess','kernel32.dll',[IntPtr],[type[]]@()),@('OpenProcessToken','advapi32.dll',[bool],[type[]]@([IntPtr],[uint32],[IntPtr])),@('GetTokenInformation','advapi32.dll',[bool],[type[]]@([IntPtr],[int],[IntPtr],[uint32],[IntPtr])),@('CloseHandle','kernel32.dll',[bool],[type[]]@([IntPtr])))){
 $method=$type.DefinePInvokeMethod($row[0],('C:\Windows\System32\'+$row[1]),$row[0],[Reflection.MethodAttributes]'Public,Static,PinvokeImpl',[Reflection.CallingConventions]::Standard,$row[2],$row[3],[Runtime.InteropServices.CallingConvention]::Winapi,[Runtime.InteropServices.CharSet]::Unicode)
 $method.SetImplementationFlags([Reflection.MethodImplAttributes]::PreserveSig)
}
$api=$type.CreateType();$memory=[Runtime.InteropServices.Marshal]::AllocHGlobal(24);$token=[IntPtr]::Zero
try{
 if(-not$api::OpenProcessToken($api::GetCurrentProcess(),8,$memory)){throw 'WINDOWS_CORE_SOURCE_PROOF_HOST_UNQUALIFIED'}
 $token=[Runtime.InteropServices.Marshal]::ReadIntPtr($memory)
 if(-not$api::GetTokenInformation($token,8,[IntPtr]::Add($memory,8),4,[IntPtr]::Add($memory,16))-or[Runtime.InteropServices.Marshal]::ReadInt32($memory,8)-ne1-or
  -not$api::GetTokenInformation($token,20,[IntPtr]::Add($memory,8),4,[IntPtr]::Add($memory,16))-or[Runtime.InteropServices.Marshal]::ReadInt32($memory,8)-ne0){throw 'WINDOWS_CORE_SOURCE_PROOF_HOST_UNQUALIFIED'}
 $identity=[Security.Principal.WindowsIdentity]::GetCurrent()
 try{$normal=$identity.ImpersonationLevel-eq[Security.Principal.TokenImpersonationLevel]::None-and-not([Security.Principal.WindowsPrincipal]::new($identity)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)}finally{$identity.Dispose()}
 if(-not$normal){throw 'WINDOWS_CORE_SOURCE_PROOF_HOST_UNQUALIFIED'}
}finally{if($token-ne[IntPtr]::Zero){[void]$api::CloseHandle($token)};[Runtime.InteropServices.Marshal]::FreeHGlobal($memory)}
. (Join-Path $PSScriptRoot 'sovereign-source-fixture-toolchain-v1.ps1') -NodeImage $NodeImage
$tools=Get-SovereignSourceFixtureToolchainV1 -FixtureNodeImage $NodeImage
if(-not[IO.File]::Exists($tools.compilerPath)-or$tools.ownedDiscoveryTerminal-ne$true){throw 'WINDOWS_CORE_SOURCE_PROOF_HOST_UNQUALIFIED'}
[Console]::WriteLine(([ordered]@{schemaVersion='stephanos.core-source-proof-host.v1';testOnly=$true;qualification='UNQUALIFIED';normalPrimaryTokenObserved=$normal;fixedToolsPresent=$true;actualCompilerPath=$tools.compilerPath;actualCompilerSha256=$tools.compilerSha256;actualSdkVersion=$tools.sdkVersion;installedRuntimeQualificationGranted=$false}|ConvertTo-Json -Compress))
$root=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
Push-Location $root
try{
 Remove-Variable -Name LASTEXITCODE -Scope Global -ErrorAction SilentlyContinue
 & $NodeImage --test scripts/sovereign-owner-observation-v1.test.mjs scripts/windows-source-proof-host-v1.test.mjs scripts/sovereign-core-source-ci-launcher-v1.test.mjs
 $gatewayNativeResult=Get-Variable -Name LASTEXITCODE -Scope Global -ErrorAction SilentlyContinue
 if($null-eq$gatewayNativeResult-or$gatewayNativeResult.Value-isnot[int]){throw 'CI_SYNCHRONOUS_NATIVE_RESULT_UNPROVEN'}
 if($gatewayNativeResult.Value-ne0){throw 'WINDOWS_CORE_COMPLETE_SOURCE_GATEWAY_FAILED'}
 & (Join-Path $PSScriptRoot 'test-sovereign-owner-observation-v1.ps1')
 if(-not$?){throw 'WINDOWS_CORE_NATIVE_OBSERVER_FIXTURES_FAILED'}
 $headers=Join-Path ([IO.Path]::GetTempPath()) ('stph-owner-headers-'+[Guid]::NewGuid().ToString('N'))
 $output=Join-Path ([IO.Path]::GetTempPath()) ('stph-owner-output-'+[Guid]::NewGuid().ToString('N'))
 [void][IO.Directory]::CreateDirectory($headers);[void][IO.Directory]::CreateDirectory($output)
 & (Join-Path $PSScriptRoot 'build-sovereign-owner-observer-native-v1.ps1') -Target Fixtures -GeneratedHeaderDirectory $headers -OutputDirectory $output
 if(-not$?){throw 'WINDOWS_CORE_NATIVE_LAUNCHER_FIXTURES_FAILED'}
 Assert-SovereignSourceFixtureToolchainStableV1
 [Console]::WriteLine('WINDOWS_CORE_SOURCE_RECIPE_PASS;testOnly=true;normalPrimaryChild=true;completeGateway=true;nativeObserver=true;nativeLauncher=true;installedRuntimeQualificationGranted=false')
}finally{Pop-Location}
