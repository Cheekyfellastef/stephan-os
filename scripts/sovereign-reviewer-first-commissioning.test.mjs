import { mkdtempSync, mkdirSync, copyFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { checkServicePermitV1 } from './reviewer-release-service.mjs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { createHash, generateKeyPairSync, sign, webcrypto } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { issueFirstReleaseV1, inspectFirstCommissioningV1 as inspect, observeCommissioningAuditV1 as observe,
  prepareFirstCommissioningV1 as prepare } from './sovereign-reviewer-first-commissioning.mjs';

test('advisory review does not replace protected receipts',()=>{
  for(const records of [[],null,[{prNumber:3779},{prNumber:3780}],
    [{prNumber:3779},{prNumber:3779},{prNumber:3780}], [{prNumber:3778}]]) {
    const result=inspect(records);
    assert.equal(result.state,'HOLD');
    assert.equal(result.installationAuthority,false);
    assert.equal(result.enrolled,false);
    assert.throws(()=>prepare(records,{}),/AUDITS_INCOMPLETE/);
  }
  assert.equal(observe({pr:{number:3778}}).reason,'REVISION_OR_SCOPE_CHANGED');
});
test('bare workflow success cannot supply evidence',()=>{
  const records=[3779,3780].map(prNumber=>({prNumber,run:{conclusion:'success'},artifact:{valid:true}}));
  assert.deepEqual(inspect(records).blockers,['3779_AUDIT_RUN_UNPROVEN','3780_AUDIT_RUN_UNPROVEN']);
});

// Isolate the state transitions. No synthetic signatures or real installation.
test('handoff expires, checks package again and consumes one local attempt',async()=>{
  const source=readFileSync(new URL('./sovereign-reviewer-first-commissioning.mjs',import.meta.url),'utf8');
  const body=source.slice(source.indexOf('export function prepareFirstCommissioningV1'));
  const stub=`
    const { createHash, createPublicKey, verify, webcrypto } = await import('node:crypto');
    const inspectFirstCommissioningV1=()=>({state:'SOURCE_AUDITS_CHECKED',audits:[]});
    const check=(ok,c)=>{if(!ok)throw Error(c)};
    const digest=data=>createHash('sha256').update(data).digest('hex');
    const sha=v=>/^[a-f0-9]{64}$/.test(v);
    const noAuthority={installationAuthority:false}, repository='fixture';
    let changed=false;
    export const change=()=>{changed=true};
    const preflight=()=>({sourceTree:'a'.repeat(40),artifactSha256:'b'.repeat(64),bytes:changed?2:1});
  `;
  assert.throws(()=>issueFirstReleaseV1(),/AUTHORITY_UNENROLLED/);
  const mod=await import('data:text/javascript;base64,'+Buffer.from(stub+body).toString('base64'));
  const fixture={sourceHead:'c'.repeat(40),sourceTree:'a'.repeat(40),artifactSha256:'b'.repeat(64),bytes:1,
    qualificationSha256:'d'.repeat(64),expiresAtUtc:new Date(Date.now()+60000).toISOString(),
    operatorApprovalRef:'https://github.com/Cheekyfellastef/stephan-os/issues/1574#issuecomment-1'};
  const build=x=>mod.prepareFirstCommissioningV1([],{...fixture,...x});
  assert.throws(()=>build({bytes:2}),/REBUILD_MISMATCH/);
  assert.throws(()=>build({expiresAtUtc:new Date(0).toISOString()}),/EXPIRED/);
  assert.throws(()=>build({operatorApprovalRef:''}),/REFERENCES/);
  const attempt=build({});
  assert.equal(attempt.takeOnce().installationAuthority,false);
  assert.throws(()=>attempt.takeOnce(),/ALREADY_USED/);
  const second=build({});
  mod.change();
  assert.throws(()=>second.takeOnce(),/RELEASE_CHANGED/);
  assert.throws(()=>second.takeOnce(),/ALREADY_USED/);
});

test('isolated release requires two distinct signed roles and binds all four files',async()=>{
  const hash=b=>createHash('sha256').update(b).digest('hex');
  const source=readFileSync(new URL('./sovereign-reviewer-first-commissioning.mjs',import.meta.url),'utf8');
  const evidence=Buffer.from('disposable evidence'),wrapper=Buffer.from('disposable wrapper');
  const gate=Buffer.from('disposable gate');
  const sid='S-1-5-21-1-2-3-1001';
  const packet={sourceHead:'a'.repeat(40),sourceTree:'b'.repeat(40),bytes:wrapper.length,
    artifactSha256:hash(wrapper),qualificationSha256:hash(evidence),
    operatorApprovalRef:'https://github.com/Cheekyfellastef/stephan-os/issues/1574#issuecomment-1',
    expiresAtUtc:new Date(Date.now()+120000).toISOString()};
  const pairs={},pins={};
  for(const role of ['operator','independent']){
    pairs[role]=generateKeyPairSync('ed25519');
    pins[role]={principalSha256:hash(role),spki:pairs[role].publicKey.export({format:'pem',type:'spki'})};
  }
  // Isolated module only. Never write a key, package or approval to disk.
  const fixture=async policy=>{
    const body=source.slice(source.indexOf('export function prepareFirstCommissioningV1'))
       .replace(/function releaseAuthority\(\) \{[\s\S]*?\n\}/,
        'const fixturePolicy='+JSON.stringify(policy)+'; export function setBinding(value){fixturePolicy.statementSha256=value;} function releaseAuthority(){return fixturePolicy;}')
      .replace(/const gateDigest='[a-f0-9]{64}'/,"const gateDigest='"+hash(gate)+"'");
    const stub=`
      const { createHash, createPublicKey, verify, webcrypto }=await import('node:crypto');
      const check=(ok,c)=>{if(!ok)throw Error(c)};
      const digest=data=>createHash('sha256').update(data).digest('hex');
      const sha=v=>/^[a-f0-9]{64}$/.test(v);
      const inspectFirstCommissioningV1=()=>({state:'SOURCE_AUDITS_CHECKED',audits:[]});
      const noAuthority={installationAuthority:false},repository='fixture';
      const preflight=()=>(${JSON.stringify(packet)});
    `;
    return import('data:text/javascript;base64,'+Buffer.from(stub+body).toString('base64'));
  };
  const mod=await fixture(pins);
  const args=[[],packet,sid,evidence,gate,wrapper];
  const req=mod.firstReleaseRequestV1(...args);
  mod.setBinding(hash(req.independent));
  const sig={};
  for(const role of Object.keys(pins))sig[role]=sign(null,Buffer.from(req[role]),pairs[role].privateKey).toString('base64');
  const issue=(values,signatures=sig)=>mod.issueFirstReleaseV1(...values,signatures);
  assert.throws(()=>issue(args,{}),/SIGNATURE_REQUIRED/);
  assert.throws(()=>issue(args,{...sig,independent:sig.operator}),/SIGNATURE_REQUIRED/);
  assert.throws(()=>issue([[],packet,sid+'2',evidence,gate,wrapper]),/ROSTER_MISMATCH/);
  for(const i of [3,4,5])assert.throws(()=>issue(args.map((a,j)=>i===j?Buffer.from('changed'):a)),/CHANGED/);
  const duplicate=await fixture({...pins,independent:{...pins.independent,spki:pins.operator.spki}});
  duplicate.setBinding(hash(req.independent));
  assert.throws(()=>duplicate.issueFirstReleaseV1(...args,sig),/DISTINCT_KEYS_REQUIRED/);
  const service=mod.runFirstReleaseSignerV1;
  const statementSha256=hash(req.independent);
  const permit={statementSha256,servicePrincipalSha256:pins.independent.principalSha256,
    expiresAtUtc:packet.expiresAtUtc,revoked:false};
  const handle=await webcrypto.subtle.importKey('pkcs8',
    pairs.independent.privateKey.export({type:'pkcs8',format:'der'}),'Ed25519',false,['sign']);
  let claimed=false;
  const host={
    readIndependentSnapshot:async()=>({observations:[],approvedPackage:packet,sid,evidence,gate,wrapper}),
    readPermit:async()=>permit,
    protectedSigningHandle:async()=>handle,
    reserveOnce:async(id,h)=>{
      assert.equal(id,'REVIEWER_FIRST_INSTALL_V1');
      assert.equal(h,statementSha256);
      if(claimed)return false;
      claimed=true;
      return true;
    }
  };
  await assert.rejects(service(host,sig.independent),/OPERATOR_SIGNATURE/);
  for(const change of [{revoked:true},{statementSha256:hash('other')},
    {servicePrincipalSha256:pins.operator.principalSha256},{expiresAtUtc:'invalid'}]){
    await assert.rejects(service({...host,readPermit:async()=>({...permit,...change})},sig.operator),/PERMIT/);
  }
  await assert.rejects(service({...host,protectedSigningHandle:async()=>null},sig.operator),/HANDLE/);
  assert.equal(claimed,false);
  const results=await Promise.allSettled([service(host,sig.operator),service(host,sig.operator)]);
  const wins=results.filter(r=>r.status==='fulfilled');
  assert.equal(wins.length,1);
  assert.equal(wins[0].value.independent,sig.independent);
  assert.equal(issue(args,{...sig,independent:wins[0].value.independent}).installationAuthority,false);
  await assert.rejects(service(host,sig.operator),/RESERVED/);
  let reads=0;
  await assert.rejects(service({...host,reserveOnce:async()=>true,
    readPermit:async()=>({...permit,revoked:++reads===3})},sig.operator),/PERMIT/);
  const out=issue(args);
  assert.equal(out.installationAuthority,false);
  assert.equal(out['qualified.txt'].toString(),['REVIEWER_FIRST_INSTALL_V1',packet.sourceHead,packet.sourceTree,
    hash(wrapper),wrapper.length,Math.floor(Date.parse(packet.expiresAtUtc)/1000),sid,hash(evidence)].join('|'));
  assert.deepEqual(out['qualification.bin'],evidence);
  assert.deepEqual(out['package.ps1'],wrapper);
  assert.deepEqual(out['confirm-sovereign-reviewer-first-install.ps1'],gate);
});

test('service policy binds the release, identity, operator reference and current evidence',()=>{
  const hash=b=>createHash('sha256').update(b).digest('hex');
  const identity='S-1-5-80-1-2-3-4-5';
  const p={sourceHead:'a'.repeat(40),sourceTree:'b'.repeat(40),operatorApprovalRef:'ref',
    expiresAtUtc:new Date(Date.now()+60000).toISOString()};
  const snapshot={approvedPackage:p,sid:'S-1-5-21-1-2-3-4',evidence:'e',gate:'g',wrapper:'w'};
  const policy={...p,schema:'stephanos.first-release-permit.v1',decision:'APPROVE_FIRST_INSTALL_ONLY',
    revoked:false,servicePrincipalSha256:hash(identity),reviewerSid:snapshot.sid,wrapperSha256:hash('w'),
    gateSha256:hash('g'),qualificationSha256:hash('e'),statementSha256:hash('s')};
  assert.equal(checkServicePermitV1(policy,snapshot,identity),policy);
  for(const field of Object.keys(policy)){
    const value=field==='revoked'?true:'invalid';
    assert.throws(()=>checkServicePermitV1({...policy,[field]:value},snapshot,identity),/HOLD/);
  }
  assert.throws(()=>checkServicePermitV1(policy,{...snapshot,evidence:'changed'},identity),/HOLD/);
});

test('Windows compiles the native SCM host and checks disposable user DPAPI isolation by entropy',
  {skip:process.platform!=='win32'},()=>{
    const path=fileURLToPath(new URL('./windows/ReviewerReleaseServiceV1.cs',import.meta.url));
    const testCode=`
      $ErrorActionPreference='Stop'
      $src=[IO.File]::ReadAllText($env:CS_SOURCE)
      $src += @'
public static class DisposableServiceCheck {
 public static bool Probe() {
  using(var job=ReviewerReleaseService.NewJob())
  using(var child=new Process()) {
   child.StartInfo=new ProcessStartInfo(Environment.SystemDirectory+"\\\\cmd.exe","/d /q");
   child.StartInfo.UseShellExecute=false;
   child.StartInfo.RedirectStandardInput=true;
   if(!child.Start())return false;
   try {
    ReviewerReleaseService.Attach(job,child);
    ReviewerReleaseService.Drain(job);
    if(!child.WaitForExit(5000))return false;
   } finally { if(!child.HasExited)child.Kill(); }
  }
  byte[] b={1,2,3}, e={7}, other={9};
  var c=ReviewerReleaseService.Seal(b,e);
  if(!System.Linq.Enumerable.SequenceEqual(b,ReviewerReleaseService.Open(c,e)))return false;
  try { ReviewerReleaseService.Open(c,other);return false; }
  catch(System.Security.Cryptography.CryptographicException){ return true; }
 }
}
'@
      Add-Type -TypeDefinition $src -ReferencedAssemblies System.dll,System.Core.dll,System.ServiceProcess.dll,System.Security.dll
      if(![DisposableServiceCheck]::Probe()){throw 'PROBE_FAILED'}
    `;
    const result=spawnSync('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
      ['-NoProfile','-NonInteractive','-Command',testCode],{env:{...process.env,CS_SOURCE:path},encoding:'utf8',timeout:30000});
    assert.equal(result.status,0,result.stderr);
  });

test('Windows validates signed deployment policy and rejects tampering, expiry and missing authority',
  {skip:process.platform!=='win32'},()=>{
    const path=fileURLToPath(new URL('./windows/ReviewerReleaseServiceV1.cs',import.meta.url));
    const code=`
      $ErrorActionPreference='Stop'
      $source=[IO.File]::ReadAllText($env:CS_SOURCE)
      $source += @'
public static class DeploymentPolicyProbe {
 public static void Test() {
  ReviewerReleaseService.Lifetime("1900003600",1900000000);
  foreach(string x in new[]{"1900000000","1900003601","untrusted!"}) {
    bool held=false;
    try { ReviewerReleaseService.Lifetime(x,1900000000); } catch(InvalidOperationException){held=true;}
    if(!held) throw new Exception("lifetime");
  }
  byte[] bytes=Encoding.UTF8.GetBytes("isolated signed deployment test");
  using(var key=new RSACryptoServiceProvider(3072,new CspParameters(24){Flags=CspProviderFlags.CreateEphemeralKey})) {
    byte[] signature=key.SignData(bytes,CryptoConfig.MapNameToOID("SHA256"));
    bool held=false;
    try {ReviewerReleaseService.VerifyPolicy(bytes,signature);}catch(InvalidOperationException){held=true;}
    if(!held)throw new Exception("uncommissioned");
    ReviewerReleaseService.TestPin=Convert.ToBase64String(key.ExportParameters(false).Modulus);
    ReviewerReleaseService.VerifyPolicy(bytes,signature);
    bytes[0]^=1;
    try {ReviewerReleaseService.VerifyPolicy(bytes,signature);}catch(InvalidOperationException){return;}
    throw new Exception("changed bytes");
  }
 }
}
'@
      $source=$source.Replace('static readonly string PolicyModulus = "";','internal static string TestPin=""; static string PolicyModulus {get{return TestPin;}}')
      Add-Type -TypeDefinition $source -ReferencedAssemblies System.dll,System.Core.dll,System.ServiceProcess.dll,System.Security.dll
      [DeploymentPolicyProbe]::Test()
    `;
    const result=spawnSync('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
      ['-NoProfile','-NonInteractive','-Command',code],{env:{...process.env,CS_SOURCE:path},encoding:'utf8',timeout:60000});
    assert.equal(result.status,0,result.stderr);
  });

test('fresh signed service package imports its worker without the checkout',()=>{
  const source=readFileSync(new URL('./windows/ReviewerReleaseServiceV1.cs',import.meta.url),'utf8');
  const manifest=source.split('static readonly string[] Modules = {')[1].split('};')[0];
  const files=Array.from(manifest.matchAll(/@"([^"]+)"/g),m=>m[1].replaceAll('\\','/'));
  assert.equal(files.shift(),'service.exe');
  assert.ok(files.includes('shared/agents/sovereignSpecialistAuthorityClosureV1.json'));
  assert.equal(new Set(files).size,files.length);
  const dir=mkdtempSync(join(tmpdir(),'reviewer-release-closure-'));
  try{
    for(const path of files){
      assert.match(path,/^(?:scripts|shared\/agents)\/[a-zA-Z0-9-]+\.(?:mjs|json)$/);
      const target=join(dir,path);
      mkdirSync(dirname(target),{recursive:true});
      copyFileSync(new URL('../'+path,import.meta.url),target);
    }
    const r=spawnSync(process.execPath,['--no-addons','--no-global-search-paths','--input-type=module',
      '-e',"import './scripts/reviewer-release-service.mjs'"],{cwd:dir,encoding:'utf8',timeout:20000});
    assert.equal(r.status,0,r.stderr);
  }finally{rmSync(dir,{recursive:true,force:true});}
});

test('release plan covers Git custody before either worker receives signing material',()=>{
  const code=readFileSync(new URL('./windows/ReviewerReleaseServiceV1.cs',import.meta.url),'utf8');
  const custody=code.slice(code.indexOf('static void CheckGitPath'),code.indexOf('static string Approval'));
  for(const dir of ['C:\\','C:\\Program Files','C:\\Program Files\\Git','C:\\Program Files\\Git\\cmd'])
    assert.ok(custody.includes('@"'+dir+'"'));
  assert.ok(custody.includes('Check(path,false,false,false)'));
  assert.ok(custody.includes('Check(GitExe,true,false,false)'));
  assert.ok(custody.includes('sha.ComputeHash(stream)'));
  const plan=code.slice(code.indexOf('static string Approval'),code.indexOf('static void CopyFixed'));
  assert.match(plan,/CheckGitPath\(\);[^]*b\.Append\(GitBinding\(git\)\);[^]*VerifyPolicy\(message/);
  const job=code.slice(code.indexOf('static void RunJob()'),code.indexOf('protected override void OnStart'));
  assert.match(job,/CheckGitPath\(\);[^]*using\(var git=File\.Open\(GitExe,FileMode\.Open,FileAccess\.Read,FileShare\.Read\)\) \{\s*CheckGitPath\(\);\s*RunVerifiedJob\(git\);\s*\}/);
  assert.match(job,/Approval\(Root,true\);[^]*Require\(approvedPlan\.Contains\("\\n"\+GitBinding\(git\)\)\);[^]*child\.Start\(\)[^]*secret=Open\([^]*Drain\(job\)/);
});
