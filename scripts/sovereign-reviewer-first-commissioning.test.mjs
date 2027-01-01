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

test('machine-separated plan evidence remains held even for a plausible exact review',async()=>{
  const {inspectMachineSeparatedReleasePlanV1:inspectMachine}=await import('./tests/ReviewerMachineEvidenceFixtureV1.mjs');
  const {buildIndependentReviewArtifact}=await import('../shared/agents/operatorMergeReviewArtifactV1.mjs');
  const plan={route:'MACHINE_SEPARATED_PLAN_EVIDENCE',repository:'Cheekyfellastef/stephan-os',
    repositoryId:'1179385578',mode:'PROVISION',sourceHead:'a'.repeat(40),sourceTree:'b'.repeat(40),
    planSha256:'c'.repeat(64),qualificationSha256:'d'.repeat(64),statementSha256:'e'.repeat(64),
    nonceSha256:'f'.repeat(64),machineIdentitySha256:'7'.repeat(64),packageSha256:'8'.repeat(64),
    verifierRevision:'9'.repeat(40),expiresAtUtc:new Date(Date.now()+60000).toISOString()};
  const current={repository:plan.repository,repositoryId:plan.repositoryId,sourceHead:plan.sourceHead,sourceTree:plan.sourceTree,machineIdentitySha256:plan.machineIdentitySha256,packageSha256:plan.packageSha256,
    verifierRevision:plan.verifierRevision};
  const run={repository:plan.repository,repositoryId:plan.repositoryId,conclusion:'success',
    sourceTree:plan.sourceTree,headSha:'1'.repeat(40),baseSha:'2'.repeat(40),id:31,attempt:1,
    prNumber:41,branch:'fixture/exact'};
  const artifact=buildIndependentReviewArtifact({repository:run.repository,prNumber:run.prNumber,
    branch:run.branch,sourceHead:run.headSha,baseSha:run.baseSha,workflowRunId:run.id,
    workflowRunAttempt:run.attempt,analysis:{schemaVersion:'stephanos.independent-security-analysis.v1',
      findings:[],counts:{P0:0,P1:0,P2:0},verdict:'clean',proofRefs:['proofs/diff/complete'],
      finalVerdict:'INDEPENDENT_SECURITY_REVIEW_CLEAN'}});
  run.payloadSha256=artifact.payloadSha256;
  const exact={plan,current,run,artifact};
  const canonical=o=>o===null||typeof o!=='object'?JSON.stringify(o):Array.isArray(o)?
    '['+o.map(canonical).join(',')+']':'{'+Object.keys(o).sort().map(k=>JSON.stringify(k)+':'+canonical(o[k])).join(',')+'}';
  const held=(fixture,blocker,raw=false)=>{
    const r=inspectMachine(raw||fixture===undefined?fixture:Buffer.from(canonical(fixture)));
    assert.equal(r.state,'HOLD');
    assert.equal(r.structurallyValidReview,false);
    for(const key of ['independenceFromSoleAdministrator','independentApproval','nativeSignaturesVerified',
      'durableNonceClaimed','mergeAuthority','installationAuthority','enrolled','qualified',
      'operatorApprovalGranted','reviewPerformed','authenticatedReviewProven','authenticatedNativePlanProven',
      'protectedAnchorEnrolled','authenticatedNativeCustody']) assert.equal(r[key],false,key);
    assert.ok(r.blockers.includes('MACHINE_RELEASE_POLICY_UNENROLLED'));
    assert.ok(r.blockers.includes('NATIVE_SERVICE_AND_POLICY_PINS_REQUIRED'));
    assert.ok(r.blockers.includes(blocker),r.blockers.join(','));
    assert.ok(Object.isFrozen(r)&&Object.isFrozen(r.blockers));
  };
  held(exact,'QUALIFIED_EXACT_REVIEW_ARTIFACT_REQUIRED'); // genuine primitive, generic clean is not specialist
  let accesses=0;
  held({get plan(){accesses++;throw Error('forbidden')}},'MACHINE_PLAN_SCOPE_INVALID',true);
  held(new Proxy({}, {ownKeys(){accesses++;throw Error('forbidden')}}),'MACHINE_PLAN_SCOPE_INVALID',true);
  held(Buffer.from('{\"plan\":{},\"plan\":{}}'),'MACHINE_PLAN_SCOPE_INVALID',true);
  assert.equal(accesses,0);
  for (const fixture of [null,undefined,{},'OPERATOR_RECEIPT']) held(fixture,'MACHINE_PLAN_SCOPE_INVALID');
  for(const key of ['route','repository','repositoryId','mode','sourceHead','sourceTree','planSha256',
    'qualificationSha256','statementSha256','nonceSha256','machineIdentitySha256','packageSha256','verifierRevision']){
    held({...exact,plan:{...plan,[key]:'x'}},'MACHINE_PLAN_SCOPE_INVALID');
  }
  for(const expiresAtUtc of ['invalid',{toString:null,valueOf:null},new Date(0).toISOString(),new Date(Date.now()+7200000).toISOString()]){
    held({...exact,plan:{...plan,expiresAtUtc}},'MACHINE_PLAN_EXPIRY_INVALID');
  }
  for(const key of Object.keys(current)) held({...exact,current:{...current,[key]:'x'}},'CURRENT_RELEASE_SCOPE_UNPROVEN');
  for(const key of ['repository','repositoryId','conclusion','sourceTree','headSha','baseSha','id','attempt','prNumber','branch','payloadSha256']){
    held({...exact,run:{...run,[key]:null}},'EXACT_REVIEW_RUN_SCOPE_UNPROVEN');
  }
  held({...exact,artifact:{...artifact,sourceHead:'9'.repeat(40)}},'QUALIFIED_EXACT_REVIEW_ARTIFACT_REQUIRED');
  held({...exact,artifact:{valid:true,specialist:{valid:true}}},'QUALIFIED_EXACT_REVIEW_ARTIFACT_REQUIRED');
  held({...exact,policyEnabled:true,independenceFromSoleAdministrator:true,installationAuthority:true,
    nativeSignaturesVerified:true,providerAuthenticated:true},'AUTHENTICATED_NATIVE_EVIDENCE_VERIFIER_REQUIRED');
});



test('machine cryptographic evidence fixture verifies both native purposes, never authority',async()=>{
  const {verifyMachineSeparatedEvidenceBytesV1:verifyEvidence}=await import('./tests/ReviewerMachineEvidenceFixtureV1.mjs');
  const {buildIndependentReviewArtifact}=await import('../shared/agents/operatorMergeReviewArtifactV1.mjs');
  const {generateKeyPairSync,createHash,sign}=await import('node:crypto');
  const hash=x=>createHash('sha256').update(x).digest('hex');
  const canonical=o=>o===null||typeof o!=='object'?JSON.stringify(o):Array.isArray(o)?
    '['+o.map(canonical).join(',')+']':'{'+Object.keys(o).sort().map(k=>JSON.stringify(k)+':'+canonical(o[k])).join(',')+'}';
  const bytes=o=>Buffer.from(canonical(o));
  const wire=o=>bytes(Object.fromEntries(Object.entries(o).map(([k,v])=>[k,Buffer.isBuffer(v)?v.toString('base64'):v])));
  const kp=Object.fromEntries(['evidence','nativePolicy','operator'].map(k=>[k,generateKeyPairSync('rsa',{modulusLength:3072,publicExponent:65537})]));
  const roles=Object.fromEntries(['operator','independent'].map(k=>{
    const pair=generateKeyPairSync('ed25519');
    return [k,{principalSha256:hash('fixture-'+k),spki:pair.publicKey.export({format:'pem',type:'spki'})}];
  }));
  const machineName='FIXTURE-MACHINE',machineIdentitySha256=hash('Stephanos.MachineIdentity.v1\n'+machineName),
    serviceSid='S-1-5-80-1-2-3-4-5';
  const anchor={verifierRevision:'a'.repeat(40),verifierSha256:hash('fixture-protected-verifier'),
    serviceSid,serviceIdentitySha256:hash('Stephanos.MachineServiceIdentity.v1\n'+machineIdentitySha256+'\n'+serviceSid),
    reviewWorkflowId:711,reviewWorkflowRevision:'c'.repeat(40),reviewWorkflowSha256:hash('fixture protected review workflow'),
    rosterOperator:roles.operator,rosterIndependent:roles.independent};
  for(const role of Object.keys(kp)){
    anchor[role+'Spki']=kp[role].publicKey.export({format:'pem',type:'spki'});
    anchor[role+'SpkiSha256']=hash(kp[role].publicKey.export({format:'der',type:'spki'}));
  }
  const repository='Cheekyfellastef/stephan-os',reviewHead='b'.repeat(40),baseSha='c'.repeat(40),
    reviewRun=713,reviewAttempt=1,reviewPr=89,reviewBranch='fixture/immutable';
  const artifact=buildIndependentReviewArtifact({repository,prNumber:reviewPr,branch:reviewBranch,
    sourceHead:reviewHead,baseSha,workflowRunId:reviewRun,workflowRunAttempt:reviewAttempt,
    analysis:{schemaVersion:'stephanos.independent-security-analysis.v1',findings:[],
      counts:{P0:0,P1:0,P2:0},verdict:'clean',proofRefs:['proofs/diff/complete'],
      finalVerdict:'INDEPENDENT_SECURITY_REVIEW_CLEAN'}});
  const reviewArtifactBytes=Buffer.from(JSON.stringify(artifact,null,2)+'\n'),reviewArchiveBytes=Buffer.from('fixture archive only; not GitHub ZIP');
  const reviewTitle='stephanos-independent-review-pr-'+reviewPr+'-head-'+reviewHead+'-binding-legacy-pull-request-target';
  const reviewRunMetadata={id:reviewRun,run_attempt:reviewAttempt,workflow_id:anchor.reviewWorkflowId,
    name:reviewTitle,display_title:reviewTitle,path:'.github/workflows/independent-merge-security-review.yml',
    event:'pull_request_target',repository:{id:1179385578,full_name:repository},status:'completed',conclusion:'success',
    pull_requests:[{number:reviewPr,head:{sha:reviewHead,ref:reviewBranch},base:{sha:baseSha,ref:'main'}}]};
  const reviewJobs=[{name:'independent-security-review',run_attempt:reviewAttempt,status:'completed',conclusion:'success',
    run_url:'https://api.github.com/repos/'+repository+'/actions/runs/'+reviewRun}];
  const reviewArtifactSet={total_count:1,artifacts:[{id:21,name:'stephanos-independent-review-'+reviewRun+'-attempt-'+reviewAttempt,
    size_in_bytes:reviewArchiveBytes.length,expired:false,workflow_run:{id:reviewRun},digest:'sha256:'+hash(reviewArchiveBytes)}]};
  const issued=new Date(Math.floor(Date.now()/1000)*1000),expiry=new Date(+issued+600000);
  const sourceHead='d'.repeat(40),sourceTree='e'.repeat(40);
  // Test-only native roster extraction; verify the signed plan matches the
  // actual fixed source declaration instead of another fixture's fake list.
  const nativeSource=readFileSync(new URL('./windows/ReviewerReleaseServiceV1.cs',import.meta.url),'utf8');
  const modules=[...nativeSource.split('static readonly string[] Modules = {')[1].split('};')[0].matchAll(/@"([^"]+)"/g)].map(m=>m[1]);
  const inputs=[...nativeSource.split('static readonly string[] Inputs = {')[1].split('};')[0].matchAll(/"([^"]+)"/g)].map(m=>m[1]);
  assert.equal(modules.length,29);assert.equal(new Set(modules).size,29);
  assert.equal(inputs.length,9);assert.equal(new Set(inputs).size,9);
  const planFor=(mode,observation)=>Buffer.from(['Stephanos.FirstReleaseSigner.v1',repository,machineName,mode,
    sourceHead,String(+expiry/1000),'C:\\Program Files\\Git\\cmd\\git.exe '+observation.git,
    ...modules.map((p,i)=>p+' '+observation.moduleDigests[i]),
    ...inputs.slice(0,observation.inputDigests.length).map((p,i)=>p+' '+observation.inputDigests[i]),''].join('\n'));
  const nativeSign=b=>sign('sha256',b,kp.nativePolicy.privateKey);
  const signed=(evidence,patch={})=>{
    const envelopeBytes=bytes({...evidence,...patch});
    return {envelopeBytes,evidenceSignature:sign('sha256',Buffer.concat([
      Buffer.from('Stephanos.MachineSeparatedEvidence.v1\n'),envelopeBytes]),kp.evidence.privateKey)};
  };
  const make=mode=>{
    const statementSha256=hash('fixture statement-'+mode);
    const rosterBytes=mode==='COUNTERSIGN'?bytes({statementSha256,...roles}):null;
    const rosterSignature=rosterBytes?nativeSign(Buffer.concat([Buffer.from('Stephanos.FirstReleaseRoster.v1\n'),rosterBytes])):null;
    const nativePlanObservation={git:hash('fixture git'),moduleDigests:modules.map(p=>hash('fixture module '+p)),
      inputDigests:inputs.slice(0,mode==='PROVISION'?1:inputs.length).map((p,i)=>hash(i?'fixture input '+p:mode))};
    if(mode==='COUNTERSIGN'){
      nativePlanObservation.inputDigests[4]=hash('fixture qualification');
      nativePlanObservation.inputDigests[5]=hash('fixture package');
      nativePlanObservation.inputDigests[7]=hash(rosterBytes);
      nativePlanObservation.inputDigests[8]=hash(rosterSignature);
    }
    const nativePlanBytes=planFor(mode,nativePlanObservation);
    const e={schemaVersion:'stephanos.machine-separated-evidence.v1',repository,repositoryId:'1179385578',
      route:'MACHINE_SEPARATED_PLAN_EVIDENCE',mode,sourceHead,sourceTree,baseSha,reviewHead,reviewTree:sourceTree,reviewPr,
      reviewWorkflowPath:'.github/workflows/independent-merge-security-review.yml',reviewWorkflowId:anchor.reviewWorkflowId,reviewWorkflowRevision:anchor.reviewWorkflowRevision,
      reviewWorkflowSha256:anchor.reviewWorkflowSha256,reviewEvent:'pull_request_target',reviewConclusion:'success',reviewP0:0,reviewP1:0,
      reviewRunMetadataSha256:hash(bytes(reviewRunMetadata)),reviewJobsSha256:hash(bytes(reviewJobs)),reviewArtifactSetSha256:hash(bytes(reviewArtifactSet)),
      reviewBranch,reviewRun,reviewAttempt,reviewAppId:1144995,reviewBotId:199175422,reviewArtifactId:21,
      reviewArchiveSha256:hash(reviewArchiveBytes),reviewArtifactBytesSha256:hash(reviewArtifactBytes),
      reviewPayloadSha256:artifact.payloadSha256,verifierRevision:anchor.verifierRevision,
      verifierSha256:anchor.verifierSha256,serviceIdentitySha256:anchor.serviceIdentitySha256,serviceSid,
      machineIdentitySha256,
      nativePolicySpkiSha256:anchor.nativePolicySpkiSha256,evidenceSpkiSha256:anchor.evidenceSpkiSha256,
      operatorSpkiSha256:anchor.operatorSpkiSha256,packageSha256:hash('fixture package'),
      planSha256:hash(nativePlanBytes),qualificationSha256:hash('fixture qualification'),statementSha256,
      rosterSha256:rosterBytes?hash(rosterBytes):null,nonceSha256:hash('fixture same nonce'),revocationEpoch:1,
      issuedAtUtc:issued.toISOString(),expiresAtUtc:expiry.toISOString(),decision:'PLAN_EVIDENCE_ONLY'};
    const input={...signed(e),nativePlanBytes,nativePlanSignature:nativeSign(nativePlanBytes),
      rosterBytes,rosterSignature,reviewArchiveBytes,reviewArtifactBytes,reviewRunMetadata,reviewJobs,reviewArtifactSet,anchor,
      current:{...e},expected:{...e,machineName,nativePlanObservation},
      revocation:{epoch:1,revoked:false,nonceSha256:e.nonceSha256,alreadyClaimed:false}};
    return {e,input};
  };
  let getterCalled=false,proxyCalled=false;
  const noAuthority=r=>{
    for(const k of ['independenceFromSoleAdministrator','independentApproval','durableNonceClaimed',
      'mergeAuthority','installationAuthority','enrolled','qualified','operatorApprovalGranted','reviewPerformed','authenticatedReviewProven','authenticatedNativePlanProven',
      'protectedAnchorEnrolled','authenticatedNativeCustody'])assert.equal(r[k],false,k);
  };
  const badGetter={get envelopeBytes(){getterCalled=true;throw Error('forbidden')}};
  const badProxy=new Proxy({}, {ownKeys(){proxyCalled=true;throw Error('forbidden')}});
  for(const hostile of [badGetter,badProxy]){const r=verifyEvidence(hostile);assert.equal(r.state,'MACHINE_EVIDENCE_HELD');
    assert.equal(r.reason,'MACHINE_OBSERVATION_NOT_DATA');noAuthority(r);}
  assert.equal(getterCalled,false);assert.equal(proxyCalled,false);
  const claims=[];
  for(const mode of ['PROVISION','COUNTERSIGN']){
    const {e,input}=make(mode),ok=verifyEvidence(wire(input));
    assert.equal(ok.state,'MACHINE_FIXTURE_CRYPTOGRAPHY_CHECKED',JSON.stringify(ok));
    assert.equal(ok.cryptographicEvidenceVerified,true);
    assert.equal(ok.fullNativePlanStructureMatched,true);
    assert.equal(ok.structurallyQualifiedReview,false); // actual generic clean, NOT qualified specialist
    noAuthority(ok);claims.push(ok.requiredClaim);
    const held=(changes,reason)=>{
      const r=verifyEvidence(wire({...input,...changes}));
      assert.equal(r.state,'MACHINE_EVIDENCE_HELD',JSON.stringify(r));
      assert.equal(r.cryptographicEvidenceVerified,false);assert.equal(r.fullNativePlanStructureMatched,false);noAuthority(r);
      assert.equal(r.reason,reason,JSON.stringify(r));
    };
    held(signed(e,{decision:'APPROVE'}),'MACHINE_EVIDENCE_PURPOSE');
    held(signed(e,{reviewBotId:267490109}),'MACHINE_REVIEW_PROVIDER_UNRECOGNIZED');
    held(signed(e,{reviewWorkflowPath:'other'}),'MACHINE_REVIEW_WORKFLOW_SCOPE_INVALID');
    held(signed(e,{reviewEvent:'workflow_dispatch'}),'MACHINE_DISPATCH_HANDOFF_VERIFIER_UNENROLLED');
    held(signed(e,{reviewEvent:'pull_request'}),'MACHINE_REVIEW_WORKFLOW_SCOPE_INVALID');
    held({reviewRunMetadata:{...reviewRunMetadata,event:'pull_request'}},'MACHINE_REVIEW_WORKFLOW_METADATA_MISMATCH');
    const falseRun={...reviewRunMetadata,pull_requests:[{...reviewRunMetadata.pull_requests[0],head:{sha:'0'.repeat(40),ref:reviewBranch}}]};
    const falseRunDigest=hash(bytes(falseRun));
    held({...signed(e,{reviewRunMetadataSha256:falseRunDigest}),reviewRunMetadata:falseRun,
      expected:{...input.expected,reviewRunMetadataSha256:falseRunDigest}},'MACHINE_REVIEW_WORKFLOW_RUNTIME_INVALID');
    const noJobs=[],noJobsDigest=hash(bytes(noJobs));
    held({...signed(e,{reviewJobsSha256:noJobsDigest}),reviewJobs:noJobs,expected:{...input.expected,reviewJobsSha256:noJobsDigest}},
      'MACHINE_REVIEW_WORKFLOW_RUNTIME_INVALID');
    const falseSet={...reviewArtifactSet,artifacts:[{...reviewArtifactSet.artifacts[0],expired:true}]};
    const falseSetDigest=hash(bytes(falseSet));
    held({...signed(e,{reviewArtifactSetSha256:falseSetDigest}),reviewArtifactSet:falseSet,
      expected:{...input.expected,reviewArtifactSetSha256:falseSetDigest}},'MACHINE_REVIEW_ARTIFACT_SET_INVALID');
    held(signed(e,{reviewP0:1}),'MACHINE_REVIEW_WORKFLOW_SCOPE_INVALID');
    held(signed(e,{reviewP1:1}),'MACHINE_REVIEW_WORKFLOW_SCOPE_INVALID');
    held(signed(e,{reviewTree:'0'.repeat(40)}),'MACHINE_REVIEW_WORKFLOW_SCOPE_INVALID');
    held(signed(e,{serviceSid:'S-1-5-80-9-2-3-4-5'}),'MACHINE_SERVICE_IDENTITY_INVALID');
    held(signed(e,{reviewRun:e.reviewRun+1}),'MACHINE_CURRENT_SCOPE_MISMATCH');
    held(signed(e,{reviewHead:'0'.repeat(40)}),'MACHINE_CURRENT_SCOPE_MISMATCH');
    held(signed(e,{packageSha256:hash('another')}),'MACHINE_CURRENT_SCOPE_MISMATCH');
    held({current:{...input.current,verifierRevision:'f'.repeat(40)}},'MACHINE_CURRENT_SCOPE_MISMATCH');
    held({current:{...input.current,verifierSha256:hash('changed verifier')}},'MACHINE_CURRENT_SCOPE_MISMATCH');
    held({anchor:{...anchor,verifierSha256:hash('replaced verifier')}},'MACHINE_TRUST_ANCHOR_MISMATCH');
    held({revocation:{...input.revocation,revoked:true}},'MACHINE_EVIDENCE_REVOKED_OR_REPLAYED');
    held({revocation:{...input.revocation,alreadyClaimed:true}},'MACHINE_EVIDENCE_REVOKED_OR_REPLAYED');
    held({revocation:{...input.revocation,epoch:2}},'MACHINE_EVIDENCE_REVOKED_OR_REPLAYED');
    held({evidenceSignature:sign('sha256',input.envelopeBytes,kp.operator.privateKey)},'MACHINE_EVIDENCE_SIGNATURE_INVALID');
    held({nativePlanSignature:sign('sha256',input.nativePlanBytes,kp.operator.privateKey)},'MACHINE_NATIVE_PLAN_SIGNATURE_INVALID');
    held({nativePlanBytes:Buffer.from('changed native plan')},'MACHINE_NATIVE_PLAN_SIGNATURE_INVALID');
    held({reviewArchiveBytes:Buffer.from('changed archive')},'MACHINE_REVIEW_ARCHIVE_MISMATCH');
    held({reviewArtifactBytes:Buffer.from('changed review file')},'MACHINE_REVIEW_ARCHIVE_MISMATCH');
    held({envelopeBytes:Buffer.from(JSON.stringify(e))},'MACHINE_EVIDENCE_NONCANONICAL');
    const prior=new Date(+issued-7200000).toISOString();
    held({...signed(e,{issuedAtUtc:prior} )},'MACHINE_EVIDENCE_EXPIRED');
    // An operator-authenticated envelope is not the protected service evidence key.
    held({anchor:{...anchor,evidenceSpki:anchor.operatorSpki}},'MACHINE_RSA_PIN_INVALID');
    held({anchor:{...anchor,evidenceSpki:kp.evidence.privateKey.export({format:'pem',type:'pkcs8'})}},'MACHINE_RSA_PIN_INVALID');
    const wrongPlan=Buffer.from(input.nativePlanBytes.toString().replace(machineName,'NOT-THE-MACHINE'));
    const wrongDigest=hash(wrongPlan);
    held({...signed(e,{planSha256:wrongDigest}),nativePlanBytes:wrongPlan,nativePlanSignature:nativeSign(wrongPlan),
      current:{...input.current,planSha256:wrongDigest},expected:{...input.expected,planSha256:wrongDigest}},
      'MACHINE_NATIVE_PLAN_SCOPE_INVALID');
    // All modified plans below have fresh valid policy and evidence signatures.
    // Their digest is also echoed by expected/current; only the independently
    // supplied fixed byte inventory detects the substitution.
    const reSigned=(plan,observation=input.expected.nativePlanObservation)=>{
      const planSha256=hash(plan);
      return {...signed(e,{planSha256}),nativePlanBytes:plan,nativePlanSignature:nativeSign(plan),
        current:{...input.current,planSha256},expected:{...input.expected,planSha256,nativePlanObservation:observation}};
    };
    const original=input.nativePlanBytes.toString(),lines=original.split('\n'),observed=input.expected.nativePlanObservation;
    const changed=(a,b)=>Buffer.from(original.replace(a,b));
    const invalid=[
      changed(observed.moduleDigests[0],hash('substituted module')),
      changed(modules[0]+' ','unknown.exe '),
      changed(modules[0]+' '+observed.moduleDigests[0]+'\n',''),
      Buffer.from(original+'foreign.exe '+hash('foreign')+'\n'),
      Buffer.from(lines.map((l,i)=>i===7?lines[8]:i===8?lines[7]:l).join('\n')),
      changed(observed.git,hash('substituted git')),
      changed(observed.inputDigests[0],hash('wrong mode')),
      changed(inputs[0]+' '+observed.inputDigests[0]+'\n',''),
      Buffer.from(original+inputs[0]+' '+observed.inputDigests[0]+'\n'),
      Buffer.from(lines.slice(0,6).concat(['fixture-only native module list','']).join('\n'))
    ];
    if(mode==='COUNTERSIGN')for(const i of [4,5,7,8])invalid.push(changed(observed.inputDigests[i],hash('substituted input '+i)));
    for(const plan of invalid)held(reSigned(plan),'MACHINE_NATIVE_PLAN_FULL_SCOPE_INVALID');
    // Even a coherently substituted signed plan and caller-supplied roster
    // observation establish structural equality only, never native authority.
    const colluding={...observed,moduleDigests:observed.moduleDigests.slice()};
    colluding.moduleDigests[1]=hash('coherently substituted fixture module');
    const specimen=verifyEvidence(wire({...input,...reSigned(planFor(mode,colluding),colluding)}));
    assert.equal(specimen.state,'MACHINE_FIXTURE_CRYPTOGRAPHY_CHECKED',JSON.stringify(specimen));
    assert.equal(specimen.fullNativePlanStructureMatched,true);
    noAuthority(specimen);
    held({expected:{...input.expected,nativePlanObservation:{...observed,git:hash('wrong observation')}}},
      'MACHINE_NATIVE_PLAN_FULL_SCOPE_INVALID');
    if(mode==='COUNTERSIGN'){
      // A colluding fixture observation is not authenticated. Even if both
      // supplied estates match, exact envelope/raw roster input digests must
      // still agree. No authority is granted even to a matching specimen.
      for(const i of [4,5,7,8]){
        const altered={...observed,inputDigests:observed.inputDigests.slice()};
        altered.inputDigests[i]=hash('observed altered input '+i);
        held(reSigned(planFor(mode,altered),altered),'MACHINE_NATIVE_PLAN_INPUT_BINDING_INVALID');
      }
    }
    const badArtifactBytes=Buffer.from(JSON.stringify({...artifact,sourceHead:'0'.repeat(40)},null,2)+'\n'),badArtifactHash=hash(badArtifactBytes);
    held({...signed(e,{reviewArtifactBytesSha256:badArtifactHash}),reviewArtifactBytes:badArtifactBytes,
      expected:{...input.expected,reviewArtifactBytesSha256:badArtifactHash}},'MACHINE_REVIEW_ARTIFACT_INVALID');
    if(mode==='COUNTERSIGN') {
      held({rosterBytes:Buffer.from('changed roster')},'MACHINE_NATIVE_ROSTER_SIGNATURE_INVALID');
      held({rosterSignature:sign('sha256',input.rosterBytes,kp.operator.privateKey)},'MACHINE_NATIVE_ROSTER_SIGNATURE_INVALID');
      held({anchor:{...anchor,rosterIndependent:roles.operator}},'MACHINE_NATIVE_ROSTER_ROLE_INVALID');
    }else held({rosterBytes:Buffer.from('unexpected')},'MACHINE_UNEXPECTED_PROVISION_ROSTER');
  }
  assert.equal(claims.length,2);assert.equal(claims[0].claimKeySha256,claims[1].claimKeySha256);
  assert.notEqual(claims[0].bindingSha256,claims[1].bindingSha256); // cross-mode nonce collision, never reusable
});

// Native claim fixture only: no installed modules, no live identity, no signature authority.
// Existing reviewer custody workflow invokes this test via sovereignCalibrationV1.test.mjs
// on windows-latest, and retains normal explicit skip on Linux.
test('Windows fixture-only machine release claim: process race, restart, lost ACK, replacement and stale input',
  {skip:process.platform!=='win32'},()=>{
    const source=fileURLToPath(new URL('./tests/ReviewerMachineClaimFixtureV1.cs',import.meta.url));
    const dir=mkdtempSync(join(tmpdir(),'reviewer-machine-claim-build-'));
    try{
      const code=`
        $ErrorActionPreference='Stop'
        $src=[IO.File]::ReadAllText($env:CS_SOURCE)
        $exe=Join-Path $env:FIXTURE_BUILD_DIR 'MachineClaimFixture.exe'
        Add-Type -TypeDefinition $src -ReferencedAssemblies System.dll,System.Core.dll -OutputAssembly $exe -OutputType ConsoleApplication
        & $exe
        if($LASTEXITCODE -ne 0){throw 'FIXTURE_PROCESS_CONTROLS_FAILED'}
      `;
      const result=spawnSync('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
        ['-NoProfile','-NonInteractive','-Command',code],{env:{...process.env,CS_SOURCE:source,FIXTURE_BUILD_DIR:dir},encoding:'utf8',timeout:60000});
      assert.equal(result.status,0,result.stderr);
      assert.match(result.stdout,/^FIXTURE_ONLY_MACHINE_CLAIM_PROCESS_CONTROLS_PASSED\s*$/m);
    } finally{rmSync(dir,{recursive:true,force:true});}
  });

test('actual reviewer gate successor binds request and offline source preparation without signing or authority',async()=>{
  const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
  const blob=bytes=>createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
  const source=readFileSync(new URL('./sovereign-reviewer-first-commissioning.mjs',import.meta.url),'utf8');
  const checkoutGate=readFileSync(new URL('./windows/confirm-sovereign-reviewer-first-install.ps1',import.meta.url));
  // Repository fixtures can be CRLF on Windows; normalize only this source
  // specimen, never actual bytes presented to the production release gate.
  const gate=Buffer.from(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(checkoutGate).replaceAll('\r\n','\n'));

  const prep=readFileSync(new URL('./prepare-reviewer-policy-pin.mjs',import.meta.url),'utf8');
  const oldGateDigest='fd5d250c2cabf3166aae84aa5851002e858138409a0ae3f53624cdf9edfe1452';
  const newGateDigest='7e4ab9fd173b8149cb62a56172605f2260e83b805c65f3e6e4492a38d2a83ded';
  const oldProfile='175ae7736cb76d4c71a3b54b8b89f3ba423f74621535d87f9872ec19346b2ade';
  const newProfile='02e199db82de0b09da74081cf79ddefedd11b193cc0a8e5c8cf0dbb0beb956fe';
  assert.equal(hash(gate),newGateDigest);
  assert.equal(blob(gate),'7f5e294870ee414aae98b42684b457c0bca618c1');
  const gateText=gate.toString('utf8');
  assert.equal(gateText.split(newProfile).length,2);
  const priorGate=Buffer.from(gateText.replace(newProfile,oldProfile));
  assert.equal(hash(priorGate),oldGateDigest);
  assert.equal(blob(priorGate),'05b721102633aabe723c1e89404ed8959d180fc8');
  assert.equal(blob(Buffer.from(source)),'ed57a7a05ccc3e5cc8921eea1d73ef518b31b5be');
  assert.equal(source.split(newGateDigest).length,2);
  const priorSource=source.replace(newGateDigest,oldGateDigest);
  assert.equal(blob(Buffer.from(priorSource)),'9acbf2c8e6ffc46dd468c4d625162ed008aec63f');
  // Exercise the actual production gate/request source unchanged; replace
  // only the subsequent preparation boundary with an inert counted return.
  // No live preflight, roster, signing, permit or native operation is called.
  const isolated=async bytes=>{
    const begin=bytes.indexOf('const gateDigest='),end=bytes.indexOf('export function issueFirstReleaseV1');
    assert.ok(begin>=0&&end>begin);
    const stub=`
      const { createHash }=await import('node:crypto');
      const check=(ok,code)=>{if(!ok)throw Error(code)};
      const digest=b=>createHash('sha256').update(b).digest('hex');
      const repository='fixture';const noAuthority={installationAuthority:false,qualified:false};
      let preparationCalls=0; export const calls=()=>preparationCalls;
      const prepareFirstCommissioningV1=()=>{preparationCalls++;return {packet:{},packetSha256:'a'.repeat(64)}};
    `;
    return import('data:text/javascript;base64,'+Buffer.from(stub+bytes.slice(begin,end)).toString('base64'));
  };
  const prior=await isolated(priorSource),current=await isolated(source);
  const evidence=Buffer.from('synthetic evidence'),wrapper=Buffer.from('synthetic wrapper');
  const packet={qualificationSha256:hash(evidence),artifactSha256:hash(wrapper),bytes:wrapper.length};
  const ask=(mod,script)=>mod.firstReleaseRequestV1([],packet,'S-1-5-21-1-2-3-4',evidence,script,wrapper);
  assert.equal(ask(prior,priorGate).installationAuthority,false);
  assert.throws(()=>ask(prior,gate),/GATE_CHANGED/);
  assert.equal(prior.calls(),1);
  const request=ask(current,gate);
  assert.equal(request.statement.gateDigest,newGateDigest);
  assert.equal(request.installationAuthority,false);
  assert.equal(request.qualified,false);
  assert.throws(()=>ask(current,priorGate),/GATE_CHANGED/);
  assert.throws(()=>ask(current,Buffer.concat([gate,Buffer.from(' ')])),/GATE_CHANGED/);
  const rawCrlf=Buffer.from(gateText.replaceAll('\n','\r\n'));
  assert.notEqual(hash(rawCrlf),newGateDigest);
  assert.throws(()=>ask(current,rawCrlf),/GATE_CHANGED/);
  assert.equal(current.calls(),1);
  // Inspect the fixed offline source pin without generating, reading or
  // accepting any key, or invoking its proposal function.
  const pinned=prep.match(/\['scripts\/sovereign-reviewer-first-commissioning\.mjs', '([a-f0-9]{40})',/);
  assert.equal(pinned?.[1],blob(Buffer.from(source)));
  assert.equal(prep.includes('9acbf2c8e6ffc46dd468c4d625162ed008aec63f'),false);
  assert.match(prep,/\['scripts\/windows\/ReviewerReleaseServiceV1\.cs', '94762f83c6b48c6adaa1c0594b8ca8d19c957bdf'/);
  assert.match(source,/const policyModulus = '';/);
});
