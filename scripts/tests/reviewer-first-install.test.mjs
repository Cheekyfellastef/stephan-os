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
