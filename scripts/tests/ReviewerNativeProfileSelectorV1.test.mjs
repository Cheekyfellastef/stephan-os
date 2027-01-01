// Source-only disabled native profile selector qualification. No real signer,
// key, service, enrollment, protected path access or installation authority.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { inspectNativeReleaseProfileV1 as inspect, requireHumanReleaseProfileV1 as requireHuman }
  from '../sovereign-reviewer-first-commissioning.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
const values=['a'.repeat(64),'S-1-5-80-1-2-3-4-5','S-1-5-80-6-7-8-9-10','b'.repeat(40),'c'.repeat(64),
  'd'.repeat(64),'e'.repeat(64),'UNENROLLED','f'.repeat(64)];
const encode=v=>Buffer.from(['Stephanos.NativeReleaseProfile.v1','MACHINE_V1',...v,''].join('\n'));
const profile=encode(values),pin=hash(profile);
test('compiled profile default and exact machine structure never enable machine signing',()=>{
  assert.doesNotThrow(()=>requireHuman());
  // No args are used by the actual entry guard; request input cannot select a route.
  assert.doesNotThrow(()=>requireHuman('MACHINE_V1',profile));
  assert.equal(inspect('HUMAN_V1',null,null),'HUMAN_DEFAULT');
  assert.equal(inspect('MACHINE_V1',pin,profile,...values),'MACHINE_PROFILE_STRUCTURE_CHECKED_NOT_ENABLED');
  for(const kind of ['',null,'machine_v1','UNKNOWN'])assert.equal(inspect(kind,pin,profile,...values),'HOLD');
  for(const p of ['',null,'0'.repeat(64)])assert.equal(inspect('MACHINE_V1',p,profile,...values),'HOLD');
  for(const b of [null,{},Buffer.alloc(0),Buffer.alloc(2049),Buffer.from(profile.toString().replace('MACHINE_V1','HUMAN_V1')),
    Buffer.concat([profile,Buffer.from('\n')]),Buffer.from(profile.toString().replaceAll('\n','\r\n'))]){
    assert.equal(inspect('MACHINE_V1',pin,b,...values),'HOLD');
  }
  for(let i=0;i<values.length;i++){
    const v=values.slice();v[i]='x';
    assert.equal(inspect('MACHINE_V1',pin,profile,...v),'HOLD');
  }
  for(const [i,j] of [[5,6],[5,8],[6,8],[7,5],[7,6],[7,8],[2,1]]){
    const v=values.slice();v[i]=v[j];const b=encode(v);
    assert.equal(inspect('MACHINE_V1',hash(b),b,...v),'HOLD');
  }
  const badSid=values.slice();badSid[1]='S-1-5-80-01-2-3-4-5';
  assert.equal(inspect('MACHINE_V1',hash(encode(badSid)),encode(badSid),...badSid),'HOLD');
  const humanEnrolled=values.slice();humanEnrolled[7]='9'.repeat(64);
  assert.equal(inspect('MACHINE_V1',hash(encode(humanEnrolled)),encode(humanEnrolled),...humanEnrolled),
    'MACHINE_PROFILE_STRUCTURE_CHECKED_NOT_ENABLED');
  let trapped=false;const proxy=new Proxy(Buffer.from(profile),{get(){trapped=true;throw Error('trap')}});
  assert.equal(inspect('MACHINE_V1',pin,proxy,...values),'HOLD');assert.equal(trapped,false);
});
test('Windows compiles incumbent disabled profile selector and matches JS canonical controls',
  {skip:process.platform!=='win32'},()=>{
    const path=fileURLToPath(new URL('../windows/ReviewerReleaseServiceV1.cs',import.meta.url));
    const code=String.raw`
      $ErrorActionPreference='Stop'
      $source=[IO.File]::ReadAllText($env:CS_SOURCE)
      $source += @'
public static class NativeReleaseProfileProbe {
 public static void Test(string pin,string encoded) {
  byte[] b=Convert.FromBase64String(encoded);
  string[] v={new string('a',64),"S-1-5-80-1-2-3-4-5","S-1-5-80-6-7-8-9-10",new string('b',40),new string('c',64),
    new string('d',64),new string('e',64),"UNENROLLED",new string('f',64)};
  Func<string,string,byte[],string[],string> inspect=(kind,digest,bytes,fields)=>
    ReviewerReleaseService.InspectReleaseProfileV1(kind,digest,bytes,fields[0],fields[1],fields[2],fields[3],
      fields[4],fields[5],fields[6],fields[7],fields[8]);
  if(inspect("HUMAN_V1",null,null,new string[9])!="HUMAN_DEFAULT")throw new Exception("human default");
  if(inspect("MACHINE_V1",pin,b,v)!="MACHINE_PROFILE_STRUCTURE_CHECKED_NOT_ENABLED")throw new Exception("machine structure");
  if(inspect("UNKNOWN",pin,b,v)!="HOLD" || inspect("MACHINE_V1","",b,v)!="HOLD" ||
    inspect("MACHINE_V1",pin,null,v)!="HOLD")throw new Exception("route or absent profile");
  for(int i=0;i<v.Length;i++) {
    string[] q=(string[])v.Clone();q[i]="x";
    if(inspect("MACHINE_V1",pin,b,q)!="HOLD")throw new Exception("changed pin "+i);
  }
  byte[] changed=(byte[])b.Clone();changed[0]^=1;
  if(inspect("MACHINE_V1",pin,changed,v)!="HOLD")throw new Exception("changed bytes");
  string[] role=(string[])v.Clone();role[5]=role[8];
  string altered="Stephanos.NativeReleaseProfile.v1\nMACHINE_V1\n"+String.Join("\n",role)+"\n";
  byte[] sameRole=Encoding.UTF8.GetBytes(altered);
  string sameRoleDigest;
  using(var h=SHA256.Create())sameRoleDigest=BitConverter.ToString(h.ComputeHash(sameRole)).Replace("-","").ToLowerInvariant();
  if(inspect("MACHINE_V1",sameRoleDigest,sameRole,role)!="HOLD")throw new Exception("operator key substitution");
  // Even structural success cannot authorize a native machine plan.
  bool held=false;
  try { ReviewerReleaseService.VerifyPolicy(b,new byte[384]); } catch(InvalidOperationException){held=true;}
  if(!held)throw new Exception("unenrolled original policy");
 }
}
'@
      Add-Type -TypeDefinition $source -ReferencedAssemblies System.dll,System.Core.dll,System.ServiceProcess.dll,System.Security.dll
      [NativeReleaseProfileProbe]::Test($env:PROFILE_DIGEST,$env:PROFILE_BYTES)
    `;
    const r=spawnSync('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
      ['-NoProfile','-NonInteractive','-Command',code],{env:{...process.env,CS_SOURCE:path,PROFILE_DIGEST:pin,
        PROFILE_BYTES:profile.toString('base64')},encoding:'utf8',timeout:60000});
    assert.equal(r.status,0,r.stderr);
  });

test('actual fixed route code rejects machine and unknown compiled variants before reading a profile',async()=>{
  const source=readFileSync(new URL('../sovereign-reviewer-first-commissioning.mjs',import.meta.url),'utf8');
  const start=source.indexOf("const releaseProfileKind = 'HUMAN_V1';"),end=source.indexOf("const policyModulus = '';");
  assert.ok(start>=0&&end>start);
  const actual=source.slice(start,end);
  // Use the coordinator's actual built-in imports for each isolated module.
  const builtinImports=source.split(/\r?\n/).filter(line=>
    /^import \{ [\w, ]+ \} from 'node:(crypto|util)';$/.test(line));
  assert.equal(builtinImports.length,2);
  const stub=builtinImports.join('\n')+'\n'+`
    const digest=b=>createHash('sha256').update(b).digest('hex');
    const sha=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
    const check=(ok,c)=>{if(!ok)throw Error(c)};
    const lstatSync=()=>{throw Error('UNEXPECTED_PROFILE_READ')};
    const readFileSync=lstatSync;
  `;
  for(const kind of ['HUMAN_V1','MACHINE_V1','UNKNOWN']){
    const body=actual.replace("const releaseProfileKind = 'HUMAN_V1';","const releaseProfileKind = '"+kind+"';");
    const mod=await import('data:text/javascript;base64,'+Buffer.from(stub+body).toString('base64'));
    if(kind==='HUMAN_V1')assert.doesNotThrow(()=>mod.requireHumanReleaseProfileV1());
    else assert.throws(()=>mod.requireHumanReleaseProfileV1(),/MACHINE_PROFILE_UNENROLLED/);
  }
  const child=readFileSync(new URL('../reviewer-release-service.mjs',import.meta.url),'utf8');
  assert.match(child,/requireHumanReleaseProfileV1\(\);\s*const data=readFileSync\(0\)/);
  const native=readFileSync(new URL('../windows/ReviewerReleaseServiceV1.cs',import.meta.url),'utf8');
  assert.match(native,/static string Approval\([^]*?\{\s*RequireHumanReleaseProfile\(folder\);\s*Check\(folder/);
  assert.match(native,/internal static void VerifyPolicy\([^]*?\{\s*Require\(ReleaseProfileKind=="HUMAN_V1"\);\s*Require\(PolicyModulus/);
  assert.match(native,/throw new InvalidOperationException\("Machine release profile not commissioned"\);/);
});
test('Windows machine-compiled fixture refuses even a valid human RSA policy signature',
  {skip:process.platform!=='win32'},()=>{
    const path=fileURLToPath(new URL('../windows/ReviewerReleaseServiceV1.cs',import.meta.url));
    const code=String.raw`
      $ErrorActionPreference='Stop'
      $source=[IO.File]::ReadAllText($env:CS_SOURCE)
      $source=$source.Replace('static readonly string ReleaseProfileKind = "HUMAN_V1";','static readonly string ReleaseProfileKind = "MACHINE_V1";')
      $source=$source.Replace('static readonly string PolicyModulus = "";','internal static string TestPin=""; static string PolicyModulus {get{return TestPin;}}')
      $source += @'
public static class DisabledMachinePolicyProbe {
 public static void Test() {
  byte[] plan=Encoding.UTF8.GetBytes("ephemeral human policy signature fixture");
  using(var key=new RSACryptoServiceProvider(3072,new CspParameters(24){Flags=CspProviderFlags.CreateEphemeralKey})) {
    byte[] signature=key.SignData(plan,CryptoConfig.MapNameToOID("SHA256"));
    ReviewerReleaseService.TestPin=Convert.ToBase64String(key.ExportParameters(false).Modulus);
    if(!key.VerifyData(plan,CryptoConfig.MapNameToOID("SHA256"),signature))throw new Exception("invalid fixture signature");
    try { ReviewerReleaseService.VerifyPolicy(plan,signature); }
    catch(InvalidOperationException) { return; }
    throw new Exception("human fallback accepted");
  }
 }
}
'@
      Add-Type -TypeDefinition $source -ReferencedAssemblies System.dll,System.Core.dll,System.ServiceProcess.dll,System.Security.dll
      [DisabledMachinePolicyProbe]::Test()
    `;
    const r=spawnSync('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
      ['-NoProfile','-NonInteractive','-Command',code],{env:{...process.env,CS_SOURCE:path},encoding:'utf8',timeout:60000});
    assert.equal(r.status,0,r.stderr);
  });

test('fully specified synthetic machine profile stays disabled through actual entry guard',async()=>{
  const source=readFileSync(new URL('../sovereign-reviewer-first-commissioning.mjs',import.meta.url),'utf8');
  const start=source.indexOf("const releaseProfileKind = 'HUMAN_V1';"),end=source.indexOf("const policyModulus = '';");
  assert.ok(start>=0&&end>start);
  let actual=source.slice(start,end);
  const pins={releaseProfileKind:'MACHINE_V1',machineProfileDigest:pin,machineProfileMachine:values[0],
    machineProfileServiceSid:values[1],machineProfileProducerSid:values[2],machineProfileVerifierRevision:values[3],
    machineProfileVerifierDigest:values[4],machineProfilePolicySpki:values[5],machineProfileEvidenceSpki:values[6],
    humanProfileSpki:values[7],operatorProfileSpki:values[8]};
  for(const [name,value] of Object.entries(pins)){
    const pattern=new RegExp("const "+name+" = '[^']*';","g");
    assert.equal([...actual.matchAll(pattern)].length,1,name);
    actual=actual.replace(pattern,"const "+name+" = '"+value+"';");
  }
  const directory='C:\\Program Files\\Stephanos\\FirstReleaseSignerV1\\profile',file=directory+'\\release-profile.txt';
  for(const [scenario,expected,reads] of [
    ['valid','MACHINE_PROFILE_NOT_COMMISSIONED',1],['bytes','MACHINE_PROFILE_INVALID',1],
    ['truncated','MACHINE_PROFILE_INVALID',1],['hardlink','MACHINE_PROFILE_FILE_REQUIRED',0],
    ['symlink','MACHINE_PROFILE_FILE_REQUIRED',0],['oversize','MACHINE_PROFILE_FILE_REQUIRED',0],
  ]){
    // Reuse the coordinator's actual built-in imports, as in the original isolated fixture.
    const builtinImports=source.split(/\r?\n/).filter(line=>
      /^import \{ [\w, ]+ \} from 'node:(crypto|util)';$/.test(line));
    assert.equal(builtinImports.length,2);
    const stub=builtinImports.join('\n')+'\n'+`
      const scenario=${JSON.stringify(scenario)},directory=${JSON.stringify(directory)},file=${JSON.stringify(file)};
      const profile=Buffer.from(${JSON.stringify(profile.toString('base64'))},'base64');
      const digest=b=>createHash('sha256').update(b).digest('hex');
      const sha=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
      const check=(ok,c)=>{if(!ok)throw Error(c)};
      export const calls=[];
      const lstatSync=p=>{
        calls.push(['lstat',p]);
        if(p===directory)return {isDirectory:()=>true,isSymbolicLink:()=>scenario==='symlink'};
        if(p!==file)throw Error('UNEXPECTED_PROFILE_PATH');
        return {isFile:()=>true,nlink:scenario==='hardlink'?2:1,size:scenario==='oversize'?2049:profile.length};
      };
      const readFileSync=p=>{
        calls.push(['read',p]);
        if(p!==file)throw Error('UNEXPECTED_PROFILE_READ');
        const b=Buffer.from(profile);
        if(scenario==='bytes')b[0]^=1;
        return scenario==='truncated'?b.subarray(1):b;
      };
    `;
    const mod=await import('data:text/javascript;base64,'+Buffer.from(stub+actual).toString('base64'));
    assert.throws(()=>mod.requireHumanReleaseProfileV1(),error=>error.message===expected,scenario);
    assert.deepEqual(mod.calls,[['lstat',directory],['lstat',file],...(reads?[['read',file]]:[])],scenario);
  }
});
