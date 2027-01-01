import { checkCustody } from '../sovereign-commander-reviewer-install.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SOVEREIGN_REVIEWER_PROFILE_FILES_V1 as files } from '../../shared/agents/sovereignInstalledReviewerProfileV1.mjs';

const root = new URL('../../', import.meta.url);
const gate = new URL('scripts/windows/confirm-sovereign-reviewer-first-install.ps1', root);
const code = readFileSync(gate,'utf8');
const hash = (bytes, name='sha256') => createHash(name).update(bytes).digest('hex');
const records = files.map(Path => {
  const data = Buffer.from(readFileSync(new URL(Path,root),'utf8').replaceAll('\r\n','\n'));
  return {Path,GitBlobSha1:hash(Buffer.concat([Buffer.from('blob '+data.length+'\0'),data]),'sha1'),
    Sha256:hash(data),ContentBase64:data.toString('base64')};
});
const head='a'.repeat(40), tree='b'.repeat(40);
function fixture(rows=records) {
  const payload=JSON.stringify({SchemaVersion:'stephanos.reviewer-install-source.v1',SourceHead:head,SourceTree:tree,Records:rows});
  // Inert input for the pure validator. No installer invocation.
  const wrapper=['# REVIEWABLE SOURCE ONLY. Run only through the existing attended installation gate.',
    '', '', '', "'"+Buffer.from(payload).toString('base64')+"'", '',
    " -ExpectedMain '"+head+"' -ReviewerSid $ReviewerSid -ExpectedInstalledHead $ExpectedInstalledHead",''].join('\n');
  const receipt={state:'SOURCE_RECONSTRUCTED',sourceHead:head,sourceTree:tree,artifactSha256:hash(wrapper),
    bytes:Buffer.byteLength(wrapper),installedByAction:false,approvalGranted:false,enrolledByAction:false};
  return {wrapper,receipt:JSON.stringify(receipt),digest:hash(wrapper)};
}
test('exact ordered protected profile, including existing installer',()=>{
  assert.equal(records.length,26);
  assert.equal(records[25].Path,'scripts/windows/install-sovereign-reviewer-profile-v1.ps1');
  const pin=code.match(/\$actual -cne '([a-f0-9]{64})'/)[1];
  assert.equal(hash(JSON.stringify(records)),pin);
  assert.notEqual(hash(JSON.stringify([...records].reverse())),pin);
});
test('no execution of wrapper, remote request, replacement or elevation',()=>{
  assert.doesNotMatch(code,/Invoke-Expression|Start-Process|RunAs|Invoke-Command|& \$package/i);
  assert.deepEqual(code.match(/ScriptBlock\]::Create\(.*?\)/g),['ScriptBlock]::Create($body)']);
  assert.match(code,/-ExpectedInstalledHead ''/);
  assert.ok(code.indexOf('$verified = Assert-ReviewerFirstInstall') < code.indexOf('ScriptBlock]::Create'));
});
test('Windows 5.1 validator accepts pinned data only', {skip:process.platform!=='win32'},()=>{
  const valid=fixture();
  const cases=[valid,{...valid,digest:'0'.repeat(64)},
    {...valid,receipt:valid.receipt.replace('false','true')},
    {...valid,receipt:valid.receipt.replace(tree,head)},
    {...valid,wrapper:valid.wrapper+' '},fixture([...records].reverse())];
  const command = `
    $ErrorActionPreference='Stop'
    $tokens=$null; $errors=$null
    $path=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${Buffer.from(fileURLToPath(gate)).toString('base64')}'))
    $ast=[Management.Automation.Language.Parser]::ParseFile($path,[ref]$tokens,[ref]$errors)
    if($errors.Count){throw 'parse failed'}
    $fn=$ast.Find({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Assert-ReviewerFirstInstall'},$false)
    . ([ScriptBlock]::Create($fn.Extent.Text))
    $cases=[Console]::In.ReadToEnd() | ConvertFrom-Json
    foreach($c in $cases){
      try {
        $null=Assert-ReviewerFirstInstall '${head}' '${tree}' $c.receipt $c.digest ([Text.Encoding]::UTF8.GetBytes($c.wrapper))
        [Console]::Write('Y')
      } catch { [Console]::Write('N') }
    }`;
  const r=spawnSync('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
    ['-NoProfile','-NonInteractive','-Command',command],{input:JSON.stringify(cases),encoding:'utf8',timeout:30000});
  assert.equal(r.status,0,r.stderr);
  assert.equal(r.stdout,'YNNNNN');
});

test('existing host needs matching source, manifest, executable and distinct identities',()=>{
  const probe={sourceHead:head,sourceTree:tree};
  const bytes=Buffer.from('fixture only');
  const manifest=Buffer.from(JSON.stringify({SchemaVersion:'stephanos.reviewer-profile-manifest.v1',
    SourceHead:head,SourceTree:tree,Files:records.map(({Path,GitBlobSha1,Sha256})=>({Path,GitBlobSha1,Sha256}))}));
  const row={SchemaVersion:'stephanos.reviewer-installation.v1',SourceHead:head,HelperSha256:hash(bytes),
    ManifestSha256:hash(manifest),InstallerSid:'S-1-5-21-1-2-3-4',ReviewerSid:'S-1-5-21-1-2-3-5'};
  const read=path=>Buffer.from(records.find(r=>r.Path===path).ContentBase64,'base64');
  const result=checkCustody(probe,row,manifest,bytes,read);
  assert.throws(()=>checkCustody(probe,row,manifest,bytes,path=>path===files[25]?bytes:read(path)),/MEMBER_CHANGED/);
  const bad=Buffer.from(manifest.toString().replace(files[0],'../elsewhere'));
  assert.throws(()=>checkCustody(probe,{...row,ManifestSha256:hash(bad)},bad,bytes,read),/MEMBER_MISSING/);
  assert.equal(result.qualified,false);
  assert.equal(result.reviewPerformed,false);
  for(const change of [{ReviewerSid:row.InstallerSid},{HelperSha256:hash(manifest)},
    {ManifestSha256:hash(bytes)},{SourceHead:tree}])
    assert.throws(()=>checkCustody(probe,{...row,...change},manifest,bytes));
  assert.throws(()=>checkCustody({...probe,sourceTree:head},row,manifest,bytes));
});
test('local launcher pins protected script and forwards an actual probe only',()=>{
  const js=readFileSync(new URL('scripts/sovereign-commander-reviewer-install.mjs',root),'utf8');
  assert.ok(js.includes(hash(code.replaceAll('\r\n','\n'))));
  assert.match(js,/Buffer.from\(JSON.stringify\(probe\)\)/);
  const accountCheck=code.indexOf('Assert-LocalReviewerAccount $ReviewerSid');
  assert.ok(accountCheck>code.indexOf('$verified = Assert-ReviewerFirstInstall'));
  assert.ok(accountCheck<code.indexOf('if (-not $LocalRelease) {'));
  for(const marker of ['INSTALL_ADMIN_REQUIRED','DISTINCT_ACCOUNT_REQUIRED','EXISTING_INSTALL_INSPECT_ONLY']) {
    assert.ok(code.includes(marker) && code.indexOf(marker)<code.indexOf('first-install.claim'));
  }
  assert.match(code,/FileMode\]::CreateNew/);
  assert.doesNotMatch(js,/ExecutionPolicy|WindowStyle|schtasks/i);
});
test('Windows release parser independently checks expiry and exact scope', {skip:process.platform!=='win32'},()=>{
  const command=`
    $ErrorActionPreference='Stop'
    $tokens=$null; $errors=$null
    $path=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${Buffer.from(fileURLToPath(gate)).toString('base64')}'))
    $ast=[Management.Automation.Language.Parser]::ParseFile($path,[ref]$tokens,[ref]$errors)
    if($errors.Count){throw 'parse failed'}
    $fn=$ast.Find({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Read-QualifiedRelease'},$false)
    . ([ScriptBlock]::Create($fn.Extent.Text))
    $check=$ast.Find({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Assert-LocalReviewerAccount'},$false)
    . ([ScriptBlock]::Create($check.Extent.Text))
    $valid=@{SID=@{Value='reviewer'};Enabled=$true}
    $admin=@{SID=@{Value='installer'};Enabled=$true}
    Assert-LocalReviewerAccount 'reviewer' @($valid) @($admin)
    foreach($u in @(@{SID=@{Value='reviewer'};Enabled=$false},$admin,@{SID=@{Value='reviewer'}})){
      try { Assert-LocalReviewerAccount 'reviewer' @($u) @($admin); [Console]::Write('X') } catch { }
    }
    try { Assert-LocalReviewerAccount 'reviewer' @($valid) @($valid); [Console]::Write('X') } catch { }
    $h='a'*40; $t='b'*40; $d='c'*64
    $line="REVIEWER_FIRST_INSTALL_V1|$h|$t|$d|123|1800000001|S-1-5-21-1-2-3-4|$d"
    foreach($value in @($line,$line.Replace($h,$t),$line.Replace('1800000001','1800000000'),$line.Replace('1800000001','1800003601'),($line+'|extra'))){
      try { $null=Read-QualifiedRelease $value $h $t $d 123 1800000000; [Console]::Write('Y') }
      catch { [Console]::Write('N') }
    }`;
  const r=spawnSync('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
    ['-NoProfile','-NonInteractive','-Command',command],{encoding:'utf8',timeout:30000});
  assert.equal(r.status,0,r.stderr);
  assert.equal(r.stdout,'YNNNN');
});
test('manual and protected releases share the Administrators SID before branching',()=>{
  const sid=code.indexOf("$admins=[Security.Principal.SecurityIdentifier]::new('S-1-5-32-544')");
  const branch=code.indexOf('if ($LocalRelease) {');
  const lookup=code.indexOf('Get-LocalGroupMember -SID $admins');
  assert.ok(sid>=0 && sid<branch && branch<lookup);
  assert.equal(code.split('$admins=').length,2);
});

// Source-only successor closure witness: incumbent 26-row profile remains
// exact; this change is not a signing, enrollment or installation approval.
test('reviewer profile successor pins only the exact retained source closure and new gate',()=>{
  const priorAggregate='175ae7736cb76d4c71a3b54b8b89f3ba423f74621535d87f9872ec19346b2ade';
  const nextAggregate='02e199db82de0b09da74081cf79ddefedd11b193cc0a8e5c8cf0dbb0beb956fe';
  const priorGate='fd5d250c2cabf3166aae84aa5851002e858138409a0ae3f53624cdf9edfe1452';
  const js=readFileSync(new URL('scripts/sovereign-commander-reviewer-install.mjs',root),'utf8');
  assert.equal(records.length,26);
  assert.deepEqual(records[4],{...records[4],Path:'scripts/battle-bridge-github-sync-policy.mjs',
    GitBlobSha1:'9f26a429d644a6ec8a1169aab09c0f8cf69cc29b',
    Sha256:'12e38c90cceff5641ed1020c6730be3b288abd764a26d61c2489ffe86f828074'});
  assert.equal(hash(JSON.stringify(records)),nextAggregate);
  assert.notEqual(hash(JSON.stringify(records)),priorAggregate);
  assert.notEqual(hash(JSON.stringify([...records].reverse())),nextAggregate);
  const wrongMember=records.map((row,i)=>i===4?{...row,
    GitBlobSha1:'c5f48299822cab72adcfb69878ebeefe95e9518b',
    Sha256:'3fc0951a46e4c63f488647c14092f77864db37d66a737d3ab89971c73108f7f3'}:row);
  assert.notEqual(hash(JSON.stringify(wrongMember)),nextAggregate);
  assert.deepEqual([...code.matchAll(/\$actual -cne '([a-f0-9]{64})'/g)].map(m=>m[1]),[nextAggregate]);
  assert.ok(js.includes(nextAggregate));
  const nextGate=hash(code.replaceAll('\r\n','\n'));
  assert.notEqual(nextGate,priorGate);
  assert.ok(js.includes(nextGate));
  // The launcher accepts a single exact gate. The historical digest is not
  // permitted as an alternate route; source-only comments do not authorize.
  assert.deepEqual([...js.matchAll(/digest\(snapshot\(gate,65536\)\)\s*!==\s*'([a-f0-9]{64})'/g)].map(m=>m[1]),[nextGate]);
  assert.deepEqual([...js.matchAll(/digest\(JSON\.stringify\(rows\)\)\s*!==\s*'([a-f0-9]{64})'/g)].map(m=>m[1]),[nextAggregate]);
});
