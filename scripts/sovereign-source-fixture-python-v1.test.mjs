import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const helper=fileURLToPath(new URL('./windows/prepare-sovereign-source-fixture-python-v1.ps1',import.meta.url));
const modulePath=fileURLToPath(new URL('./windows/starfield-native-build/pinned_python_runtime.ps1',import.meta.url));
const manifestPath=fileURLToPath(new URL('./windows/starfield-native-build/python_runtime_v1.json',import.meta.url));
const source=readFileSync(helper,'utf8').replaceAll('\r\n','\n');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const literal=value=>"'"+value.replaceAll("'","''")+"'";
function winps(body){try{return execFileSync('C:/Windows/System32/WindowsPowerShell/v1.0/powershell.exe',
 ['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from("$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue';Set-StrictMode -Version Latest;. "+literal(helper)+";"+body,'utf16le').toString('base64')],
 {encoding:'utf8',windowsHide:true,timeout:45000,maxBuffer:1024*1024,stdio:['ignore','pipe','pipe']}).trim();}catch(error){const errors=[...String(error.stderr||'').matchAll(/<S S="Error">([\s\S]*?)<\/S>/g)].map(row=>row[1].replaceAll('_x000D__x000A_','\n'));throw Error((errors.join('')||String(error.stderr||('WinPS fixture exit '+error.status+'; stdout='+error.stdout))).slice(0,3000));}}

test('fixture package reuses exact canonical PSF37 source without changing machine runtime constants',()=>{
 const manifest=JSON.parse(readFileSync(manifestPath,'utf8'));
 assert.equal(sha(readFileSync(modulePath)),'2bb909987d68cccf31ad026e9c56369199b0a2b987c9e22da0f5c66fbc7ac25b');
 assert.equal(sha(readFileSync(manifestPath)),'cd4d94e5bbb28e644113013617363541d957bd50c403ca37ed4b56fe42ef8e92');
 assert.equal(manifest.files.length,37);assert.equal(manifest.files.reduce((sum,row)=>sum+row.bytes,0),24450611);
 assert.equal(new Set(manifest.files.map(row=>row.name.toLowerCase())).size,37);
 for(const value of [manifest.archiveUrl,manifest.archiveSha256])assert.ok(readFileSync(modulePath,'utf8').includes(value));
 assert.ok(source.includes('2bb909987d68cccf31ad026e9c56369199b0a2b987c9e22da0f5c66fbc7ac25b'));
 assert.ok(source.includes('cd4d94e5bbb28e644113013617363541d957bd50c403ca37ed4b56fe42ef8e92'));
 assert.doesNotMatch(source,/\$script:RuntimeInstallRoot\s*=|\$script:RuntimeTrustedSids\s*=|Install-FixedPythonRuntime\s+\$/);
});

test('capture and hosted cache preparation remain separate, closed and unqualified',()=>{
 for(const name of ['Get-SovereignSourceFixturePythonCacheRootV1','Read-SovereignSourceFixturePythonCaptureV1'])assert.ok(source.includes('function '+name+' {'));
 assert.match(source,/GetFolderPath\(\[Environment\+SpecialFolder\]::LocalApplicationData\)/);
 assert.match(source,/StephanosSourceFixturePython-3\.14\.10-v1/);
 assert.match(source,/\$MyInvocation\.InvocationName-ne'\.'/);
 assert.match(source,/GITHUB_ACTIONS-cne'true'.*RUNNER_ENVIRONMENT-cne'github-hosted'/);
 assert.match(source,/MoveFileExW\(\$stage,\$root,0\)/);
 assert.match(source,/CreateDirectoryW\(\$stage,\$security\.Attributes\)/);
 assert.match(source,/CreateFileW\(\$path,3221356544,0,\$security\.Attributes,1,/);
 assert.match(source,/sourceOnly=\$true;qualification='UNQUALIFIED';installedRuntimeQualificationGranted=\$false/);
 assert.doesNotMatch(source,/Remove-Item|DeleteFile|SetAccessControl|RunAs|Start-Process|Process\]::Start|Invoke-WebRequest|Install-Package|pip\.exe|SetTokenInformation|AdjustTokenPrivileges/);
 assert.ok(source.indexOf('SFPy-PinFile $state')<source.indexOf('$module=New-Module'));
 assert.match(source,/OpenProcess\(0x101000,\$false,\$native::GetCurrentProcessId\(\)\)/);
 assert.match(source,/ElapsedMilliseconds-lt1800000/);assert.match(source,/WaitForSingleObject\(\$self,0\)-eq258/);
 assert.match(source,/New-FixedPythonRuntime 'source-fixture-read-v1' \$m \$continuation/);
 assert.match(source,/SFPy-AssertContext \$context/);
});

test('actual WinPS import and readonly37 capture retain real handles and make no preparation call',
 {skip:process.platform!=='win32',timeout:60000},t=>{
 const before=sha(readFileSync(modulePath)),manifestBefore=sha(readFileSync(manifestPath));
 const output=winps(String.raw`
$capture=Read-SovereignSourceFixturePythonCaptureV1
try{
 $capture.AssertStable();$capture.heldPins.AssertStable()
 if($capture.files.Count-ne37-or$capture.version-cne'3.14.10'-or$capture.qualification-cne'UNQUALIFIED'-or-not$capture.sourceOnly-or$capture.installedRuntimeQualificationGranted){throw 'READONLY_CAPTURE_SHAPE'}
 if($capture.manifestSha256-cne'cd4d94e5bbb28e644113013617363541d957bd50c403ca37ed4b56fe42ef8e92'){throw 'READONLY_MANIFEST_PIN'}
 $cacheRoot=$null;$cacheDisposition='VALIDATED'
 try{$cacheRoot=Get-SovereignSourceFixturePythonCacheRootV1}catch{if($_.Exception.Message-notmatch'SOURCE_FIXTURE_PYTHON_(?:ACL_|SECURITY_|DIRECTORY_|PHYSICAL_)'){throw};$cacheDisposition='HELD_EXISTING_TEMP_UNQUALIFIED'}
 if($capture.role-ceq'TEST_ONLY_TEMP_PACKAGE'-and$cacheDisposition-cne'VALIDATED'){throw 'CAPTURE_CACHE_ROOT_INCOHERENT'}
 [ordered]@{role=$capture.role;files=$capture.files.Count;root=$capture.root;cacheRoot=$cacheRoot;cacheDisposition=$cacheDisposition;sourceOnly=$capture.sourceOnly;installedRuntimeQualificationGranted=$capture.installedRuntimeQualificationGranted}|ConvertTo-Json -Compress
}finally{$capture.Dispose()}
try{$capture.AssertStable();throw 'CLOSED_CAPTURE_ACCEPTED'}catch{if($_.Exception.Message-notmatch'SOURCE_FIXTURE_PYTHON_CAPTURE_CLOSED'){throw}}
[Console]::Write('')
`);
 const row=JSON.parse(output);assert.equal(row.files,37);assert.equal(row.sourceOnly,true);assert.equal(row.installedRuntimeQualificationGranted,false);
 assert.ok(['CANONICAL_READ_ONLY_PACKAGE','TEST_ONLY_TEMP_PACKAGE'].includes(row.role));
 if(row.cacheDisposition==='VALIDATED')assert.match(row.cacheRoot,/\\AppData\\Local\\Temp\\StephanosSourceFixturePython-3\.14\.10-v1$/);
 else{assert.equal(row.role,'CANONICAL_READ_ONLY_PACKAGE');assert.equal(row.cacheRoot,null);assert.equal(row.cacheDisposition,'HELD_EXISTING_TEMP_UNQUALIFIED');}
 t.diagnostic('Readonly37 role='+row.role+'; cache-root observation='+row.cacheDisposition+'; no preparation');
 assert.equal(sha(readFileSync(modulePath)),before);assert.equal(sha(readFileSync(manifestPath)),manifestBefore);
});

test('actual raw ACL memory vectors refuse foreign writers, unprotected cache and wrong owner',
 {skip:process.platform!=='win32'},()=>{
 const output=winps(String.raw`
$sid=SFPy-Sid;$good='O:'+$sid+'G:'+$sid+'D:P(A;;FA;;;SY)(A;;FA;;;BA)(A;;FA;;;'+$sid+')'
Assert-SovereignSourceFixturePythonDescriptorV1 ([Security.AccessControl.RawSecurityDescriptor]::new($good)) $sid 'cache'
$cases=@(($good.Replace('D:P','D:')),($good+'(A;;FW;;;WD)'),($good.Replace(('O:'+$sid),'O:BA')))
foreach($case in $cases){try{Assert-SovereignSourceFixturePythonDescriptorV1 ([Security.AccessControl.RawSecurityDescriptor]::new($case)) $sid 'cache';throw 'BAD_CACHE_ACL_ACCEPTED'}catch{if($_.Exception.Message-notmatch'SOURCE_FIXTURE_PYTHON_'){throw}}}
[Console]::Write('ACL_MEMORY_CASES=4')
`);
 assert.equal(output,'ACL_MEMORY_CASES=4');
});

test('ACL diagnostic memory vectors preserve original denials and expose only closed descriptor facts',
 {skip:process.platform!=='win32'},()=>{
 const rows=JSON.parse(winps(String.raw`
$sid=SFPy-Sid;$owner=[Security.Principal.SecurityIdentifier]::new($sid)
$good='O:'+$sid+'G:'+$sid+'D:P(A;;FA;;;SY)(A;;FA;;;BA)(A;;FA;;;'+$sid+')'
$empty=[Security.AccessControl.RawAcl]::new(2,0)
$present=[Security.AccessControl.ControlFlags]::DiscretionaryAclPresent
$cases=@(
 [pscustomobject]@{Name='null';Descriptor=$null;Role='ancestor';Code='ACL_UNPROVEN'},
 [pscustomobject]@{Name='ownerAbsent';Descriptor=[Security.AccessControl.RawSecurityDescriptor]::new($present,$null,$owner,$null,$empty);Role='ancestor';Code='ACL_UNPROVEN'},
 [pscustomobject]@{Name='ownerOther';Descriptor=[Security.AccessControl.RawSecurityDescriptor]::new($good.Replace(('O:'+$sid),'O:S-1-5-21-1-2-3-999'));Role='source';Code='ACL_UNPROVEN'},
 [pscustomobject]@{Name='daclAbsent';Descriptor=[Security.AccessControl.RawSecurityDescriptor]::new([Security.AccessControl.ControlFlags]::None,$owner,$owner,$null,$null);Role='ancestor';Code='ACL_UNPROVEN'},
 [pscustomobject]@{Name='daclNull';Descriptor=[Security.AccessControl.RawSecurityDescriptor]::new($present,$owner,$owner,$null,$null);Role='ancestor';Code='ACL_UNPROVEN'},
 [pscustomobject]@{Name='daclEmpty';Descriptor=[Security.AccessControl.RawSecurityDescriptor]::new($present,$owner,$owner,$null,$empty);Role='ancestor';Code='ACL_UNPROVEN'},
 [pscustomobject]@{Name='cacheOwner';Descriptor=[Security.AccessControl.RawSecurityDescriptor]::new($good.Replace(('O:'+$sid),'O:BA'));Role='cache';Code='CACHE_ACL_OWNER_OR_PROTECTION'},
 [pscustomobject]@{Name='cacheProtection';Descriptor=[Security.AccessControl.RawSecurityDescriptor]::new($good.Replace('D:P','D:'));Role='cache';Code='CACHE_ACL_OWNER_OR_PROTECTION'},
 [pscustomobject]@{Name='foreignWriter';Descriptor=[Security.AccessControl.RawSecurityDescriptor]::new($good+'(A;;FW;;;WD)');Role='cache';Code='ACL_FOREIGN_WRITER'}
)
$original=[Console]::Error;$writer=[IO.StringWriter]::new();$rows=@()
try{
 [Console]::SetError($writer)
 foreach($case in $cases){
  $writer.GetStringBuilder().Clear()|Out-Null
  try{Assert-SovereignSourceFixturePythonDescriptorV1 $case.Descriptor $sid $case.Role ([pscustomobject]@{Phase='SOURCE_CAPTURE';ObjectCategory='SOURCE_VOLUME_ROOT'});throw 'DENIAL_DISAPPEARED'}catch{if($_.Exception.Message-cne('SOURCE_FIXTURE_PYTHON_'+$case.Code)){throw}}
  $line=$writer.ToString().Trim();if(-not$line.StartsWith('SOURCE_FIXTURE_PYTHON_ACL_DIAGNOSTIC ')){throw 'DIAGNOSTIC_MISSING'}
  $row=$line.Substring('SOURCE_FIXTURE_PYTHON_ACL_DIAGNOSTIC '.Length)|ConvertFrom-Json
  $rows+=[pscustomobject]@{name=$case.Name;denial=$case.Code;diagnostic=$row}
 }
}finally{[Console]::SetError($original);$writer.Dispose()}
$rows|ConvertTo-Json -Depth 5 -Compress
`));
 const expected={null:'DESCRIPTOR_NULL',ownerAbsent:'OWNER_ABSENT',ownerOther:'OWNER_UNTRUSTED',daclAbsent:'DACL_ABSENT',daclNull:'DACL_NULL',daclEmpty:'DACL_EMPTY',cacheOwner:'CACHE_OWNER_NOT_RUNNER',cacheProtection:'CACHE_DACL_UNPROTECTED',foreignWriter:'FOREIGN_WRITE_ALLOW'};
 assert.equal(rows.length,Object.keys(expected).length);
 for(const {name,diagnostic:row} of rows){
  assert.equal(row.status,'OBSERVED');assert.equal(row.subpredicate,expected[name]);
  assert.equal(row.phase,'SOURCE_CAPTURE');assert.equal(row.objectCategory,'SOURCE_VOLUME_ROOT');
  assert.equal(row.sourceOnly,true);assert.equal(row.runtimeQualificationGranted,false);
  assert.doesNotMatch(JSON.stringify(row),/S-1-|\\|O:|G:|D:/);
 }
 assert.equal(rows.find(row=>row.name==='ownerOther').diagnostic.ownerClass,'OTHER');
 assert.equal(rows.find(row=>row.name==='daclNull').diagnostic.daclNull,true);
 assert.equal(rows.find(row=>row.name==='daclEmpty').diagnostic.daclCount,0);
 const foreign=rows.find(row=>row.name==='foreignWriter').diagnostic;
 assert.equal(foreign.daclCount,4);assert.equal(foreign.forbiddenMask,0x500d0156);assert.ok(Number.isInteger(foreign.accessMask));
});

test('ACL metadata is lexical and diagnostic failure remains UNKNOWN while original HOLD throws',
 {skip:process.platform!=='win32'},()=>{
 const row=JSON.parse(winps(String.raw`
$sid=SFPy-Sid
$state=[pscustomobject]@{Root=$script:SFPyHomeV1;Phase='SOURCE_CAPTURE';Domain='SOURCE'}
$rootContext=SFPy-AclContext $state 'C:\' 'ancestor'
$moduleContext=SFPy-AclContext $state (Join-Path $script:SFPyHomeV1 'starfield-native-build\pinned_python_runtime.ps1') 'source'
$revalidated=SFPy-AclContext $state 'C:\' 'ancestor' $true
$untrusted=[pscustomobject]@{Phase=@('SOURCE_CAPTURE','S-1-5-21-1-2-3-999');ObjectCategory='C:\private\sensitive'}
$sanitized=New-SovereignSourceFixturePythonAclDiagnosticV1 $null $sid 'unrecognized-role' $untrusted 'unrecognized-denial' $null
$invalid=New-SovereignSourceFixturePythonAclDiagnosticV1 ([pscustomobject]@{BinaryLength='S-1-5-21-1-2-3-999'}) $sid 'ancestor' $null 'ACL_UNPROVEN' $null
$unknownContext=SFPy-AclContext ([pscustomobject]@{Domain='unexpected'}) 'C:\' 'ancestor'
$original=[Console]::Error;$writer=[IO.StringWriter]::new()
try{
 [Console]::SetError($writer)
 function New-SovereignSourceFixturePythonAclDiagnosticV1 {throw 'PRIVATE_DIAGNOSTIC_FAILURE'}
 try{Assert-SovereignSourceFixturePythonDescriptorV1 $null $sid 'ancestor' $rootContext;throw 'DENIAL_DISAPPEARED'}catch{if($_.Exception.Message-cne'SOURCE_FIXTURE_PYTHON_ACL_UNPROVEN'){throw}}
 $fallback=$writer.ToString().Trim().Substring('SOURCE_FIXTURE_PYTHON_ACL_DIAGNOSTIC '.Length)|ConvertFrom-Json
}finally{[Console]::SetError($original);$writer.Dispose()}
[ordered]@{rootContext=$rootContext;moduleContext=$moduleContext;revalidated=$revalidated;sanitized=$sanitized;invalid=$invalid;unknownContext=$unknownContext;fallback=$fallback}|ConvertTo-Json -Depth 5 -Compress
`));
 assert.deepEqual(row.rootContext,{Phase:'SOURCE_CAPTURE',ObjectCategory:'SOURCE_VOLUME_ROOT'});
 assert.equal(row.moduleContext.ObjectCategory,'CANONICAL_MODULE');assert.equal(row.revalidated.Phase,'SOURCE_REVALIDATE');
 assert.equal(row.sanitized.phase,'UNKNOWN');assert.equal(row.sanitized.role,'UNKNOWN');assert.equal(row.sanitized.objectCategory,'UNKNOWN');assert.equal(row.sanitized.subpredicate,'UNKNOWN');
 assert.equal(row.invalid.status,'UNKNOWN');assert.equal(row.invalid.descriptorBytes,'UNKNOWN');assert.deepEqual(row.unknownContext,{Phase:'UNKNOWN',ObjectCategory:'UNKNOWN'});
 assert.doesNotMatch(JSON.stringify(row),/S-1-|private|sensitive|PRIVATE_DIAGNOSTIC_FAILURE/);
 assert.deepEqual(row.fallback,{status:'UNKNOWN',sourceOnly:true,runtimeQualificationGranted:false});
});

test('actual memory ZIP inventory rejects missing, duplicate, case, path, reparse and length variants',
 {skip:process.platform!=='win32'},()=>{
 const output=winps(String.raw`
$manifest=Get-Content -LiteralPath __MANIFEST__ -Raw|ConvertFrom-Json
function GoodRows{return @($manifest.files|ForEach-Object{[pscustomobject]@{FullName=$_.name;Name=$_.name;Length=$_.bytes;CompressedLength=1;ExternalAttributes=0}})}
$good=GoodRows;Assert-SovereignSourceFixturePythonZipInventoryV1 $good $manifest
foreach($case in @('missing','duplicate','case','path','reparse','length','extra')){
 $rows=GoodRows
 switch($case){'missing'{$rows=@($rows|Select-Object -Skip 1)}'duplicate'{$rows[1]=$rows[0]}'case'{$rows[0].FullName='PYTHON.EXE';$rows[0].Name='PYTHON.EXE'}'path'{$rows[0].FullName='../python.exe'}'reparse'{$rows[0].ExternalAttributes=0x400}'length'{$rows[0].Length++}'extra'{$rows+= $rows[0]}}
 try{Assert-SovereignSourceFixturePythonZipInventoryV1 $rows $manifest;throw 'BAD_ZIP_INVENTORY_ACCEPTED'}catch{if($_.Exception.Message-notmatch'SOURCE_FIXTURE_PYTHON_ZIP_'){throw}}
}
[Console]::Write('ZIP_MEMORY_CASES=8')
`.replace('__MANIFEST__',literal(manifestPath)));
 assert.equal(output,'ZIP_MEMORY_CASES=8');
});
