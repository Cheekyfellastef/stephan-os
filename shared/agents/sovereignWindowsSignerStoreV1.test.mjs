import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { prepareWindowsSignerDepositV1 } from './sovereignWindowsSignerStoreV1.mjs';

const source=readFileSync(new URL('./sovereignWindowsSignerStoreV1.mjs',import.meta.url),'utf8');
const installer=readFileSync(new URL('../../scripts/windows/install-sovereign-signer-deposit-v1.ps1',import.meta.url),'utf8');
test('signer store refuses unknown roles and never permits a fourth root or non-Windows production store', async()=>{
  for(const role of ['root','admin','../../other',null]) await assert.rejects(prepareWindowsSignerDepositV1(role),/UNKNOWN_ROLE/);
  if(process.platform!=='win32') await assert.rejects(prepareWindowsSignerDepositV1('reviewer'),/WINDOWS_ROLE_SCOPE/);
  assert.match(installer,/FileMode\]::CreateNew/);
  assert.doesNotMatch(installer,/Enable-LocalUser|Start-Process|ExecutionPolicy|Set-Content/i);
  assert.match(source,/DataProtectionScope\]::CurrentUser/);
  assert.doesNotMatch(source,/DataProtectionScope\]::LocalMachine/);
});

// Never touch the production root. Isolate the DPAPI domain and use only the
// disposable runner identity in memory. No fixture route in shipped code.
function fixtureSource() {
  const start=source.indexOf('  $local='),end=source.indexOf('  $scope=');
  assert.ok(start>0 && end>start);
  return (source.slice(0,start)+source.slice(end))
    .replaceAll('stephanos.windows-role-key.v1','stephanos.disposable-ci-key.v1')
    .replace(/import \{ proveSpecialistPossessionV1, signSpecialistReviewV1 \} from .*?;/,'')
    .replace("if ($operation -eq 'read' -or $operation -eq 'staged') {","if ($operation -eq 'read' -or $operation -eq 'staged') {throw 'FIXTURE_DENIES_SLOT_ACCESS'");
}
function child(body,input='') {
  const run=spawnSync(process.execPath,['--input-type=module','-e',fixtureSource()+'\n'+body],
    {input,encoding:'utf8',timeout:90000,maxBuffer:32768});
  assert.equal(run.status,0,'disposable signer test failed: '+(run.stderr?.match(/Error: [A-Z_]+/)?.[0]||'child failure'));
  return run.stdout;
}
test('fresh process reopens sealed Ed25519 deposit and refuses tampering or role swaps', {timeout:180000},()=>{
  const windows=process.platform==='win32';
  // Non-Windows hosts exercise only the WebCrypto envelope using a temporary
  // test-only KEK stand-in. Windows exercises the actual user DPAPI.
  const substitute=windows?'':"windows = (r,o,p,b)=>Buffer.from(b);";
  const deposit=child(substitute+`
    const packet=await prepareWindowsSignerDepositV1('reviewer');
    process.stdout.write(JSON.stringify(packet));
  `);
  const result=child(substitute+`
    const {default:assert}=await import('node:assert/strict');
    const {readFileSync}=await import('node:fs');
    const packet=JSON.parse(readFileSync(0,'utf8'));
    const record=JSON.parse(packet.sealedDeposit),pin=packet.spkiSha256;
    const key=await restore(record,'reviewer',pin);
    assert.equal(key.extractable,false);
    await assert.rejects(subtle.exportKey('pkcs8',key));
    await assert.rejects(restore(record,'auditor',pin));
    await assert.rejects(restore(record,'reviewer','0'.repeat(64)));
    for (const field of ['sealed','wrapped','spki']) {
      const bytes=Buffer.from(record[field],'base64'); bytes[0]^=1;
      await assert.rejects(restore({...record,[field]:bytes.toString('base64')},'reviewer',pin));
    }
    if(process.platform==='win32') await assert.rejects(restore({...record,role:'witness'},'witness',pin));
    // Only fixture file reads use a stand-in. DPAPI still runs in a fresh process on Windows.
    const protect=windows;
    windows=(r,o,p,b)=>['staged','read'].includes(o)?Buffer.from(packet.sealedDeposit):protect(r,o,p,b);
    const probe=stage=>beginWindowsSignerReadbackV1('reviewer',stage,packet.publicPem,pin,packet.depositSha256);
    const a=probe('staged'), b=probe('installed');
    const signed=await answerWindowsSignerReadbackV1(a.challenge);
    assert.equal(a.finish(signed).possessionVerified,true);
    assert.throws(()=>a.finish(signed),/ALREADY_USED/);
    assert.throws(()=>b.finish(signed),/NOT_VERIFIED/);
    const next=probe('installed');
    const observed=next.finish(await answerWindowsSignerReadbackV1(next.challenge));
    assert.equal(observed.qualified,false);
    assert.equal(observed.identityVerified,false);
    await assert.rejects(answerWindowsSignerReadbackV1({...next.challenge,depositSha256:'0'.repeat(64)}),/DEPOSIT_CHANGED/);
    process.stdout.write('verified');
  `,deposit);
  assert.equal(result,'verified');
});
test('Windows installer parses without invoking it',{skip:process.platform!=='win32'},()=>{
  const command="$t=$null;$e=$null;[void][Management.Automation.Language.Parser]::ParseInput([Console]::In.ReadToEnd(),[ref]$t,[ref]$e);if($e.Count){exit 2}";
  const r=spawnSync('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
    ['-NoProfile','-NonInteractive','-Command',command],{input:installer,timeout:30000});
  assert.equal(r.status,0);
});

test('custodian verifies each exact signed receipt before and after exclusive creation',async()=>{
  const {generateKeyPairSync,sign}=await import('node:crypto');
  const {privateKey,publicKey}=generateKeyPairSync('ed25519');
  const pub=publicKey.export({type:'spki',format:'der'}).toString('base64');
  const script=installer.match(/--input-type=commonjs -e "([^"]+)"/)[1];
  const resume=installer.split('if ($VerifyExisting) {')[1].split('} else {')[0];
  assert.match(resume,/EXISTING_SLOT_REQUIRED/);
  assert.doesNotMatch(resume,/CreateNew|New-ProtectedDirectory|WriteAll|FileStream/);
  assert.ok(installer.indexOf("Confirm-RoleReadback 'staged'")>0);
  assert.ok(installer.indexOf("Confirm-RoleReadback 'staged'")<installer.indexOf('FileMode]::CreateNew'));
  assert.ok(installer.indexOf("Confirm-RoleReadback 'installed'")>installer.indexOf('SLOT_READBACK_FAILED'));
  const q={role:'reviewer',stage:'staged',spkiSha256:'a'.repeat(64),depositSha256:'b'.repeat(64),issuedAt:Date.now(),nonce:'c'.repeat(64)};
  const bytes=Buffer.from('stephanos.windows-signer-readback.v1\0'+JSON.stringify(Object.values(q)));
  const sig=sign(null,bytes,privateKey).toString('base64');
  const run=(request,stage)=>spawnSync(process.execPath,['--input-type=commonjs','-e',script],
    {input:JSON.stringify([request,pub,sig,stage]),encoding:'utf8',timeout:5000});
  assert.equal(run(q,'staged').stdout,'VERIFIED');
  assert.equal(run(q,'installed').status,2);
  assert.equal(run({...q,role:'witness'},'staged').status,2);
});
