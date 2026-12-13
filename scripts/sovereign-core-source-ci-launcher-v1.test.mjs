import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync,mkdtempSync,mkdirSync,writeFileSync,readdirSync,lstatSync,realpathSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,sep,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const launcherPath=join(root,'scripts/windows/fixtures/SovereignCoreSourceCiLauncherV1.cs');
const runnerPath=join(root,'scripts/windows/run-sovereign-core-source-fixtures-ci-v1.ps1');
const primitivePath=join(root,'scripts/windows/build-sovereign-owner-observer-native-v1.ps1');
const childRecipePath=join(root,'scripts/windows/sovereign-core-source-fixtures-child-v1.ps1');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const read=path=>readFileSync(path,'utf8').replaceAll('\r\n','\n');
const literal=value=>"'"+value.replaceAll("'","''")+"'";

test('test-only launcher has one closed resource and no caller-selected process or runtime qualification',()=>{
 const source=read(launcherPath);
 assert.match(source,/value\.Count==9/);
 assert.match(source,/new\[\]\{"repositoryRoot","nodeImage","nodeSha256","sourceHead","pythonImage","pythonSha256","pythonManifestJson","pythonManifestSha256","pythonRole"\}/);
 assert.match(source,/arguments\.Length==0/);
 assert.match(source,/sovereign-core-source-fixtures-child-v1\.ps1/);
 assert.match(source,/ -NodeImage /);
 assert.doesNotMatch(source,/AdjustTokenPrivileges|ImpersonateLoggedOnUser|SetThreadToken|ShellExecute|Process\.Start|SANDBOX_INERT|LogonUser|TerminateProcess/);
 for(const field of ['sourceOnly=true','installed=false','runtimeQualificationGranted=false','osOperatorQualificationGranted=false'])assert.ok(source.includes(field));
});

test('real token checks precede resume and both token branches share atomic owned Job and handle-list',()=>{
 const source=read(launcherPath);
 assert.match(source,/CreateRestrictedToken\(parentToken,1\|4,1,ref disabled/);
 assert.match(source,/CreateProcessAsUserW\(restricted/);
 assert.match(source,/:CreateProcessW\(PowerShell/);
 assert.match(source,/new IntPtr\(0x2000d\)/);assert.match(source,/new IntPtr\(0x20002\)/);
 const token=source.indexOf('CHILD_NORMAL_PRIMARY_UNPROVEN'),resume=source.indexOf('Need(ResumeThread(process.thread)');
 assert.ok(token>0&&resume>token);
 assert.match(source,/TokenNumber\(childToken,8\)==1&&TokenNumber\(childToken,20\)==0&&!EnabledAdministrators\(childToken\)&&TokenSid\(childToken\)==sid/);
 assert.ok(source.indexOf('NoThreadToken(process.thread)')<resume);
 assert.match(source,/DeadlineMilliseconds=1200000, OutputMaximum=64\*1024\*1024/);
 assert.match(source,/CustodyUnresolved=true;retained.AddRange\(pins\)/);
 assert.ok(source.includes('{"PATHEXT",".EXE"}'),'fresh WinPS must recognize only the fixed native extension');
});

test('outer source fixture uses captured compile custody and the same verified output buffer',()=>{
 const source=read(runnerPath);
 assert.match(source,/param\(\)/);assert.match(source,/\$args.Count-ne 0/);
 assert.ok(source.includes(hash(readFileSync(primitivePath))),'exact current atomic primitive must be committed');
 assert.match(source,/Get-Command node\.exe -CommandType Application/);
 assert.match(source,/Get-AuthenticodeSignature -LiteralPath/);
 assert.match(source,/Read-SovereignSourceFixturePythonCaptureV1/);assert.match(source,/CoreSourceCiRetainedPythonV1/);
 assert.match(source,/Assert-CoreSourceCiSignatureV1 \$pythonCapture\.pythonImage/);assert.match(source,/O=Python Software Foundation/);
 assert.match(source,/Invoke-OwnerCompilerInJobV1/);
 assert.match(source,/Read-CoreSourceCiCapturedBytesV1 \$imagePin 2097152/);
 assert.match(source,/\[Reflection\.Assembly\]::Load\(\$imageBytes\)/);
 assert.doesNotMatch(source,/Start-Process|Process\]::Start|\.Kill\(|-Verb RunAs|Add-Type|SetToken|Impersonate/);
 assert.ok(source.indexOf('Pin-CoreSourceCiFileV1 (Join-Path $PSScriptRoot')<source.indexOf('. ([ScriptBlock]::Create($primitiveText'));
});

function cleanup(directory){
 const actual=realpathSync.native(directory),temporary=realpathSync.native(tmpdir());
 assert.ok(actual.startsWith(temporary+sep));assert.match(actual.slice(temporary.length+1),/^stph-ci-launcher-fixture-[A-Za-z0-9]+$/);
 const inspect=path=>{for(const entry of readdirSync(path,{withFileTypes:true})){const file=join(path,entry.name);assert.equal(lstatSync(file).isSymbolicLink(),false);assert.ok(realpathSync.native(file).startsWith(actual+sep));if(entry.isDirectory())inspect(file);}};
 inspect(actual);rmSync(actual,{recursive:true,force:true});
}

test('actual runner resolves the first Application when PATH contains multiple node images',
 {skip:process.platform!=='win32',timeout:10000},()=>{
 const directory=realpathSync.native(mkdtempSync(join(tmpdir(),'stph-ci-launcher-fixture-')));
 const alternate=join(directory,'node.exe');writeFileSync(alternate,Buffer.alloc(0));
 const assignments=read(runnerPath).split('\n').filter(line=>/^ \$node(?:Command|Path)=/.test(line));
 assert.ok(assignments.some(line=>line.includes('Get-Command node.exe -CommandType Application')));
 const script=`$ErrorActionPreference='Stop'\n$all=@(Get-Command node.exe -CommandType Application -ErrorAction Stop)\nif($all.Count-lt2){throw 'CI_DUPLICATE_PATH_NOT_EXERCISED'}\n${assignments.join('\n')}\nif($nodePath-ine ${literal(process.execPath)}){throw 'CI_FIRST_APPLICATION_NOT_SELECTED'}\n[Console]::WriteLine('CI_FIRST_APPLICATION_PASS')\n`;
 try{
  const stdout=execFileSync('C:/Windows/System32/WindowsPowerShell/v1.0/powershell.exe',
   ['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],
   {encoding:'utf8',windowsHide:true,timeout:8000,maxBuffer:65536,env:{...process.env,PATH:dirname(process.execPath)+';'+directory+';'+process.env.PATH}});
  assert.match(stdout,/CI_FIRST_APPLICATION_PASS/);
 }finally{cleanup(directory);}
});

test('actual child preflight refuses missing native dispatch environment before any native invocation',
 {skip:process.platform!=='win32',timeout:10000},()=>{
 const env={SystemRoot:'C:\\Windows',WINDIR:'C:\\Windows',PATH:dirname(process.execPath),TEMP:process.env.TEMP,TMP:process.env.TMP};
 for(const key of ['USERPROFILE','USERNAME','USERDOMAIN','APPDATA','LOCALAPPDATA'])env[key]=process.env[key];
 const preflight=read(childRecipePath).split('\n').filter(line=>line.startsWith('if($env:PATHEXT-cnotin')||line==="$env:PATHEXT='.EXE'");assert.equal(preflight.length,2);
 assert.ok(read(childRecipePath).indexOf(preflight[0])<read(childRecipePath).indexOf('DefineDynamicAssembly'));
 assert.ok(read(childRecipePath).indexOf(preflight[1])>read(childRecipePath).indexOf(preflight[0]));
 assert.ok(read(childRecipePath).indexOf(preflight[1])<read(childRecipePath).indexOf('DefineDynamicAssembly'));
 const script=`$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue';try{${preflight.join('\n')};throw 'MISSING_ENV_ACCEPTED'}catch{if($_.Exception.Message-cne'CI_NATIVE_DISPATCH_ENV_UNPROVEN'){throw};[Console]::WriteLine('PREFLIGHT_REFUSED_BEFORE_NATIVE')}`;
 const args=['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')];
 const options={encoding:'utf8',windowsHide:true,timeout:8000,maxBuffer:65536};
 for(const rejected of [null,'.CPL','.EXE;.TXT','.exe']){
  const observed=execFileSync('C:/Windows/System32/WindowsPowerShell/v1.0/powershell.exe',args,{...options,env:rejected===null?env:{...env,PATHEXT:rejected}});
  assert.match(observed,/PREFLIGHT_REFUSED_BEFORE_NATIVE/);
 }
});

test('actual recipe result checks distinguish native exit0 exit7 missing image and PowerShell success/error',
 {skip:process.platform!=='win32',timeout:15000},()=>{
 const directory=realpathSync.native(mkdtempSync(join(tmpdir(),'stph-ci-launcher-fixture-')));
 const passed=join(directory,'pass.ps1'),failed=join(directory,'fail.ps1');writeFileSync(passed,"[Console]::WriteLine('PRIVATE_PS_PASS')");writeFileSync(failed,"throw 'PRIVATE_PS_TERMINATING_ERROR'");
 const lines=read(childRecipePath).split('\n');
 const preflight=lines.filter(line=>line.startsWith('if($env:PATHEXT-cnotin')||line==="$env:PATHEXT='.EXE'");
 const clear=lines.filter(line=>line.startsWith(' Remove-Variable -Name LASTEXITCODE'));
 const nativeCheck=lines.filter(line=>/^ \$gatewayNativeResult=|^ if\(\$null-eq\$gatewayNativeResult|^ if\(\$gatewayNativeResult.Value-ne0/.test(line));
 const psCheck=lines.filter(line=>line.includes("if(-not$?){throw 'WINDOWS_CORE_NATIVE_OBSERVER_FIXTURES_FAILED'}"));
 assert.equal(preflight.length,2);assert.equal(clear.length,1);assert.equal(nativeCheck.length,3);assert.equal(psCheck.length,1);
 const env={SystemRoot:'C:\\Windows',WINDIR:'C:\\Windows',PATH:dirname(process.execPath),PATHEXT:'.EXE',TEMP:process.env.TEMP,TMP:process.env.TMP};for(const key of ['USERPROFILE','USERNAME','USERDOMAIN','APPDATA','LOCALAPPDATA'])env[key]=process.env[key];
 try{
  for(const role of ['version','exit7','missing','ps-pass','ps-error']){
   const invocation=role==='version'?`& ${literal(process.execPath)} --version`:role==='exit7'?`& ${literal(process.execPath)} -e 'process.exit(7)'`:`& ${literal(join(directory,'missing.exe'))}`;
   const native=`& ${literal(process.execPath)} --version\n${clear[0]}\ntry{\n${invocation}\n${nativeCheck.join('\n')}\nif('${role}'-cne'version'){throw 'BAD_NATIVE_RESULT_ACCEPTED'}\n}catch{\n$result=Get-Variable -Name LASTEXITCODE -Scope Global -ErrorAction SilentlyContinue\nif('${role}'-ceq'exit7'-and$_.Exception.Message-ceq'WINDOWS_CORE_COMPLETE_SOURCE_GATEWAY_FAILED'-and$null-ne$result-and$result.Value-eq7){}elseif('${role}'-ceq'missing'-and$_.FullyQualifiedErrorId-match'CommandNotFoundException'-and$null-eq$result){}else{throw}\n}`;
   const ps=`& ${literal(process.execPath)} -e 'process.exit(7)'\ntry{\n& ${literal(role==='ps-pass'?passed:failed)}\n${psCheck[0]}\nif('${role}'-cne'ps-pass'){throw 'BAD_PS_RESULT_ACCEPTED'}\nif((Get-Variable LASTEXITCODE -Scope Global).Value-ne7){throw 'PS_TEST_STALE_NATIVE_RESULT_NOT_EXERCISED'}\n}catch{if('${role}'-cne'ps-error'-or$_.Exception.Message-cne'PRIVATE_PS_TERMINATING_ERROR'){throw}}`;
   const script=`$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue'\n${preflight.join('\n')}\nif($env:PATHEXT-cne'.EXE'){throw 'FIXED_NATIVE_EXTENSION_NOT_RESTORED'}\n${role.startsWith('ps-')?ps:native}\n[Console]::WriteLine('RESULT_ROLE_PASS=${role}')`;
   const stdout=execFileSync('C:/Windows/System32/WindowsPowerShell/v1.0/powershell.exe',['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{encoding:'utf8',windowsHide:true,timeout:10000,maxBuffer:65536,env});
   assert.ok(stdout.includes('RESULT_ROLE_PASS='+role));
  }
 }finally{cleanup(directory);}
});

test('actual fixed private child is primary and contained; malformed/hash/missing-input cases never resume',
 {skip:process.platform!=='win32',timeout:90000},t=>{
 const directory=realpathSync.native(mkdtempSync(join(tmpdir(),'stph-ci-launcher-fixture-')));
 const windows=join(directory,'scripts','windows');mkdirSync(windows,{recursive:true});
 const pythonSources=join(windows,'starfield-native-build');mkdirSync(pythonSources);
 for(const name of ['owned_job.py','native_build.py','governor_owner_fixture.py'])writeFileSync(join(pythonSources,name),readFileSync(join(root,'scripts/windows/starfield-native-build',name)));
 const child=join(windows,'sovereign-core-source-fixtures-child-v1.ps1');
 const linger=Buffer.from('Start-Sleep -Seconds 20','utf16le').toString('base64');
 writeFileSync(child,"param([string]$NodeImage)\n$ErrorActionPreference='Stop'\n$identity=[Security.Principal.WindowsIdentity]::GetCurrent()\ntry{if($identity.ImpersonationLevel-ne[Security.Principal.TokenImpersonationLevel]::None-or([Security.Principal.WindowsPrincipal]::new($identity)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)){throw 'PRIVATE_CHILD_NOT_NORMAL'}}finally{$identity.Dispose()}\n& $NodeImage --version\nif(-not(Test-Path Variable:LASTEXITCODE)-or$LASTEXITCODE-ne0){throw 'PRIVATE_NODE_NATIVE_DISPATCH_FAILED'}\n$owned=[Diagnostics.ProcessStartInfo]::new('C:/Windows/System32/WindowsPowerShell/v1.0/powershell.exe','-NoLogo -NoProfile -NonInteractive -EncodedCommand "+linger+"');$owned.UseShellExecute=$false;$owned.CreateNoWindow=$true\n$descendant=[Diagnostics.Process]::Start($owned);if($null-eq$descendant){throw 'PRIVATE_DESCENDANT_NOT_CREATED'};$descendant.Dispose()\n[Console]::WriteLine('CORE_SOURCE_CI_PRIVATE_CHILD_ONLY')\n");
 const nodeSha=hash(readFileSync(process.execPath));
 const script=String.raw`$ErrorActionPreference='Stop'
$root=__ROOT__;$scratch=$root;$output=$root;$sdkBin='C:\Windows\System32'
$pins=[Collections.Generic.List[IDisposable]]::new()
$directoryPins=[Collections.Generic.List[IntPtr]]::new();$pinnedDirectories=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
$runner=[IO.File]::ReadAllText(__RUNNER__)
$tokens=$null;$errors=$null;$ast=[Management.Automation.Language.Parser]::ParseInput($runner,[ref]$tokens,[ref]$errors)
if($errors.Count){throw 'CI_RUNNER_PARSE_FAILED'}
foreach($name in @('New-CoreSourceCiPinApiV1','Pin-CoreSourceCiParentsV1','Pin-CoreSourceCiFileV1','Read-CoreSourceCiCapturedBytesV1')){
 $nodes=@($ast.FindAll({param($node)$node-is[Management.Automation.Language.FunctionDefinitionAst]-and$node.Name-ceq$name},$true))
 if($nodes.Count-ne 1){throw 'CI_RUNNER_EXACT_FUNCTION_REQUIRED'};. ([ScriptBlock]::Create($nodes[0].Extent.Text))
}
$pinApi=New-CoreSourceCiPinApiV1
$primitive=Pin-CoreSourceCiFileV1 __PRIMITIVE__ '__PRIMITIVE_HASH__'
$bytes=Read-CoreSourceCiCapturedBytesV1 $primitive 131072
$source=[Text.UTF8Encoding]::new($false,$true).GetString($bytes).Replace([string][char]13,'')
$first=$source.IndexOf('function Quote-Argument([string]$argument){',[StringComparison]::Ordinal)
$last=$source.IndexOf('$script:OwnerObserverCompilerCustodyUnresolvedV1=$false',$first,[StringComparison]::Ordinal)
if($first-lt 0-or$last-le$first){throw 'CI_TEST_PRIMITIVE_BOUNDARY'};. ([ScriptBlock]::Create($source.Substring($first,$last-$first)))
$script:OwnerObserverCompilerCustodyUnresolvedV1=$false
$unit=Pin-CoreSourceCiFileV1 __LAUNCHER__
$pythonManifest=Pin-CoreSourceCiFileV1 __PYTHON_MANIFEST__
$pythonJson=[Text.UTF8Encoding]::new($false,$true).GetString((Read-CoreSourceCiCapturedBytesV1 $pythonManifest 16384))
$pythonData=$pythonJson|ConvertFrom-Json
$pythonHash=($pythonData.files|Where-Object{$_.name-ceq'python.exe'}).sha256
$csc='C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe';$null=Pin-CoreSourceCiFileV1 $csc
$references=@();foreach($name in @('mscorlib.dll','System.dll','System.Core.dll','System.Web.Extensions.dll')){$file=Join-Path ([IO.Path]::GetDirectoryName($csc)) $name;$null=Pin-CoreSourceCiFileV1 $file;$references+='/reference:'+$file}
$cases=@('positive','wrong-hash','extra-key','missing-input','python-wrong-image','python-wrong-hash','python-manifest-hash')
foreach($case in $cases){
 $context=[ordered]@{repositoryRoot=$root;nodeImage=__NODE__;nodeSha256='__NODE_HASH__';sourceHead=('a'*40);pythonImage='C:\Program Files\Stephanos\BuildRuntimes\Python-3.14.10-amd64-v1\python.exe';pythonSha256=$pythonHash;pythonManifestJson=$pythonJson;pythonManifestSha256=$pythonManifest.Sha256;pythonRole='CANONICAL_READ_ONLY_PACKAGE'}
 if($case-ceq'wrong-hash'){$context.nodeSha256='0'*64}
 if($case-ceq'extra-key'){$context.callerCommand='REFUSE'}
 if($case-ceq'missing-input'){$context.repositoryRoot=Join-Path $root 'absent'}
 if($case-ceq'python-wrong-image'){$context.pythonImage='C:\Windows\System32\python.exe'}
 if($case-ceq'python-wrong-hash'){$context.pythonSha256='0'*64}
 if($case-ceq'python-manifest-hash'){$context.pythonManifestSha256='0'*64}
 $resource=Join-Path $root ($case+'.json');[IO.File]::WriteAllText($resource,($context|ConvertTo-Json -Compress),[Text.UTF8Encoding]::new($false));$null=Pin-CoreSourceCiFileV1 $resource
 $image=Join-Path $root ($case+'.exe');$compiler=$csc;$arguments=@('/nologo','/noconfig','/nostdlib+','/platform:x64','/target:exe','/optimize+','/warnaserror+',('/out:'+$image),('/resource:'+$resource+',Stephanos.CoreSourceCi.ManifestV1'),'/main:Stephanos.Sovereign.Fixtures.SovereignCoreSourceCiLauncherV1')+$references+@($unit.Path)
 $compiled=Invoke-OwnerCompilerInJobV1
 if($compiled.ExitCode-ne 0){throw ('CI_TEST_COMPILE_FAILED:'+ $compiled.StandardOutput+$compiled.StandardError)};Assert-BuildDescendantsExited
 $capture=Pin-CoreSourceCiFileV1 $image;$assembly=[Reflection.Assembly]::Load((Read-CoreSourceCiCapturedBytesV1 $capture 2097152));$type=$assembly.GetType('Stephanos.Sovereign.Fixtures.SovereignCoreSourceCiLauncherV1',$true)
 $entry=$type.GetMethod('Main',[Reflection.BindingFlags]'Public,Static');$exit=$entry.Invoke($null,@(,[string[]]@()))
 if(($case-ceq'positive'-and$exit-ne 0)-or($case-cne'positive'-and$exit-eq 0)){throw ('CI_TEST_CASE_FAILED:'+ $case)}
 if($type.GetProperty('CustodyUnresolved').GetValue($null,$null)){throw 'CI_TEST_CUSTODY_UNKNOWN'}
 Assert-BuildDescendantsExited
 if($entry.Invoke($null,@(,[string[]]@('not-admitted')))-eq 0){throw 'CI_TEST_ARGUMENT_ACCEPTED'}
 [Console]::WriteLine('CI_LAUNCHER_CASE_PASS='+$case)
}
foreach($pin in $pins){$pin.Dispose()}
` .replace('__ROOT__',literal(directory)).replace('__RUNNER__',literal(runnerPath))
 .replace('__PRIMITIVE__',literal(primitivePath)).replace('__PRIMITIVE_HASH__',hash(readFileSync(primitivePath)))
 .replace('__LAUNCHER__',literal(launcherPath)).replace('__NODE__',literal(process.execPath)).replace('__NODE_HASH__',nodeSha);
 const boundScript=script.replace('__PYTHON_MANIFEST__',literal(join(root,'scripts/windows/starfield-native-build/python_runtime_v1.json')));
 const harness=join(directory,'private-harness.ps1');writeFileSync(harness,boundScript);
 try{
  const stdout=execFileSync('C:/Windows/System32/WindowsPowerShell/v1.0/powershell.exe',['-NoLogo','-NoProfile','-NonInteractive','-File',harness],{encoding:'utf8',windowsHide:true,timeout:80000,maxBuffer:2*1024*1024});
  for(const name of ['positive','wrong-hash','extra-key','missing-input','python-wrong-image','python-wrong-hash','python-manifest-hash'])assert.ok(stdout.includes('CI_LAUNCHER_CASE_PASS='+name));
  assert.equal(stdout.split('CORE_SOURCE_CI_PRIVATE_CHILD_ONLY').length-1,1);
  const row=stdout.split(/\r?\n/).filter(line=>line.startsWith('{')).map(line=>JSON.parse(line)).find(row=>row.schemaVersion==='stephanos.core-source-ci-launcher.v1');
  assert.ok(row);for(const key of ['childPrimary','childElevationZero','childSameSid','atomicOwnedJob','childTerminal','jobEmpty','sourceOnly'])assert.equal(row[key],true);
  for(const key of ['childEnabledAdministrators','childThreadImpersonation','installed','runtimeQualificationGranted','osOperatorQualificationGranted'])assert.equal(row[key],false);
  assert.equal(row.pythonClosureMembers,37);assert.equal(row.pythonRole,'CANONICAL_READ_ONLY_PACKAGE');assert.match(row.pythonManifestSha256,/^[a-f0-9]{64}$/);
  t.diagnostic('Actual private fixture branch: '+row.parentTokenBranch+'; terminal/owned descendant empty; runtime qualification false');
 }finally{cleanup(directory);}
});
