// Local-only role process. This is software protection at rest, not a hardware
// key or protection from arbitrary code already executing as the same principal.
// Only a separately approved, protected installation may use production slots.
import { createHash, createPublicKey, randomBytes, verify, webcrypto } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { proveSpecialistPossessionV1, signSpecialistReviewV1 } from './sovereignSpecialistSigningV1.mjs';

const roles = Object.freeze(['reviewer','auditor','witness']);
const schema = 'stephanos.windows-role-key.v1';
const subtle = webcrypto.subtle;
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const requireState = (ok, reason) => { if (!ok) throw Error(reason); };

// No PowerShell profile, inherited environment, private signing key or secret
// argv. Binary stdin/stdout are private pipes to this fixed child. The 32 byte
// wrapping secret is never sent to an operator, error, file or logging sink.
const helper = String.raw`
$ErrorActionPreference='Stop'
$PSModuleAutoLoadingPreference='None'
try {
  [void][Reflection.Assembly]::Load('System.Security, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b03f5f7f11d50a3a')
  $id=[Security.Principal.WindowsIdentity]::GetCurrent()
  $sid=$id.User.Value
  $principal=[Security.Principal.WindowsPrincipal]::new($id)
  $local=[Security.Principal.NTAccount]::new([Environment]::MachineName,('Stephanos'+$role))
  if ($principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator) -or
      $local.Translate([Security.Principal.SecurityIdentifier]).Value -cne $sid) {throw 'ROLE'}
  $scope=[Security.Cryptography.DataProtectionScope]::CurrentUser
  $entropy=[Text.Encoding]::UTF8.GetBytes('stephanos.windows-role-key.v1|'+$role+'|'+$sid+'|'+$pin)
  if ($operation -eq 'read' -or $operation -eq 'staged') {
    $dir='C:\Program Files\Stephanos\SovereignSignerV1'
    $path=$dir+'\'+$role+'.json'
    if ($operation -eq 'staged') {
      $dir='C:\Program Files\Stephanos\ReviewerFirstInstallV1'
      $path=$dir+'\'+$role+'.sealed'
    }
    $trusted=@('S-1-5-18','S-1-5-32-544')
    foreach($p in @('C:\','C:\Program Files','C:\Program Files\Stephanos',$dir,$path)){
      if([IO.File]::GetAttributes($p) -band [IO.FileAttributes]::ReparsePoint){throw 'LINK'}
      $file=$p -ceq $path
      $acl=if($file){[IO.File]::GetAccessControl($p)}else{[IO.Directory]::GetAccessControl($p)}
      $owners=$trusted
      if($p -in @('C:\','C:\Program Files')){$owners=$trusted+@('S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464')}
      if($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -notin $owners){throw 'OWNER'}
      foreach($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){
        if($rule.AccessControlType -ne 'Allow' -or $rule.IdentityReference.Value -in $owners -or
           ($rule.PropagationFlags -band [Security.AccessControl.PropagationFlags]::InheritOnly)){continue}
        if($file -and $rule.IdentityReference.Value -ne $sid){throw 'READER'}
        $mask=if($p -eq 'C:\'){0x500D0140}else{0x500D0156}
        if($rule.FileSystemRights -band $mask){throw 'WRITE'}
      }
    }
    $stream=[IO.File]::Open($path,'Open','Read','Read')
    try {
      if($stream.Length -lt 1 -or $stream.Length -gt 8192){throw 'SIZE'}
      $output=[IO.BinaryReader]::new($stream).ReadBytes([int]$stream.Length)
      if($output.Length -ne $stream.Length){throw 'SHORT'}
    } finally {$stream.Dispose()}
  } else {
    $inputBytes=[IO.BinaryReader]::new([Console]::OpenStandardInput()).ReadBytes(4097)
    if($operation -eq 'seal' -and $inputBytes.Length -eq 32){
      $output=[Security.Cryptography.ProtectedData]::Protect($inputBytes,$entropy,$scope)
    } elseif($operation -eq 'open' -and $inputBytes.Length -gt 32 -and $inputBytes.Length -le 4096){
      $output=[Security.Cryptography.ProtectedData]::Unprotect($inputBytes,$entropy,$scope)
      if($output.Length -ne 32){throw 'KEY'}
    } else {throw 'SHAPE'}
  }
  [Console]::OpenStandardOutput().Write($output,0,$output.Length)
} catch {exit 2} finally {
  if($inputBytes){[Array]::Clear($inputBytes,0,$inputBytes.Length)}
  if($output){[Array]::Clear($output,0,$output.Length)}
  if($id){$id.Dispose()}
}
`;

function windows(role, operation, pin, input=Buffer.alloc(0)) {
  requireState(process.platform === 'win32' && process.arch === 'x64' && roles.includes(role)
    && ['seal','open','read','staged'].includes(operation) && typeof pin==='string' && /^[0-9a-f]{64}$/.test(pin),
    'WINDOWS_ROLE_SCOPE_REQUIRED');
  const script = "$role='"+role+"';$operation='"+operation+"';$pin='"+pin+"';"+helper;
  const root = 'C:\\Windows';
  const r = spawnSync(root+'\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
    ['-NoLogo','-NoProfile','-NonInteractive','-Command',script],
    {env:{SystemRoot:root,windir:root},cwd:root+'\\System32',shell:false,timeout:15000,
      maxBuffer:16384,input,stdio:['pipe','pipe','pipe']});
  if (r.error || r.status!==0 || r.signal || r.stderr?.length || !r.stdout?.length) {
    r.stdout?.fill(0);
    throw Error('WINDOWS_PROTECTION_UNPROVEN');
  }
  return r.stdout;
}

const kw = raw => subtle.importKey('raw',raw,'AES-KW',false,['wrapKey','unwrapKey']);
const decode = (s,max) => {
  requireState(typeof s==='string' && s.length<=max*2,'KEY_RECORD_INVALID');
  const b=Buffer.from(s,'base64');
  requireState(b.length>0 && b.length<=max && b.toString('base64')===s,'KEY_RECORD_INVALID');
  return b;
};
async function createRecord(role) {
  requireState(roles.includes(role),'UNKNOWN_ROLE');
  const pair=await subtle.generateKey('Ed25519',true,['sign','verify']);
  const spki=Buffer.from(await subtle.exportKey('spki',pair.publicKey));
  const pin=digest(spki);
  const raw=randomBytes(32);
  try {
    const wrapped=await subtle.wrapKey('pkcs8',pair.privateKey,await kw(raw),'AES-KW');
    const sealed=windows(role,'seal',pin,raw);
    return {schema,role,spki:spki.toString('base64'),wrapped:Buffer.from(wrapped).toString('base64'),
      sealed:sealed.toString('base64')};
  } finally { raw.fill(0); }
}
async function restore(record, role, pin) {
  requireState(roles.includes(role) && record?.schema===schema && record.role===role &&
    Object.keys(record).sort().join(',')==='role,schema,sealed,spki,wrapped','KEY_RECORD_INVALID');
  const spki=decode(record.spki,64);
  const wrapped=decode(record.wrapped,56);
  requireState(digest(spki)===pin && wrapped.length===56,'KEY_PIN_MISMATCH');
  const pub=createPublicKey({key:spki,type:'spki',format:'der'});
  requireState(pub.asymmetricKeyType==='ed25519','WRONG_ALGORITHM');
  const raw=windows(role,'open',pin,decode(record.sealed,4096));
  try {
    requireState(raw.length===32,'KEY_RECORD_INVALID');
    const key=await subtle.unwrapKey('pkcs8',wrapped,await kw(raw),'AES-KW','Ed25519',false,['sign']);
    const nonce=randomBytes(32);
    requireState(verify(null,nonce,pub,Buffer.from(await subtle.sign('Ed25519',key,nonce))),'WRONG_KEY');
    return key;
  } finally { raw.fill(0); }
}

// Return only a sealed deposit to the local custodian. No replacement or
// implicit trust. A protected, read-only slot and separate public pin are needed.
export async function prepareWindowsSignerDepositV1(role) {
  const record=await createRecord(role);
  const spki=decode(record.spki,64), pin=digest(spki);
  await restore(record,role,pin);
  const publicPem=createPublicKey({key:spki,type:'spki',format:'der'}).export({type:'spki',format:'pem'});
  return {sealedDeposit:JSON.stringify(record),depositSha256:digest(JSON.stringify(record)),publicPem,spkiSha256:pin,artifactSha256:digest(publicPem),
    installed:false,qualified:false,enrolled:false};
}
async function installed(role,pin,phase='read',depositSha256) {
  const bytes=windows(role,phase,pin);
  if(depositSha256!==undefined) requireState(digest(bytes)===depositSha256,'DEPOSIT_CHANGED');
  const record=JSON.parse(bytes.toString('utf8'));
  requireState(Buffer.from(JSON.stringify(record)).equals(bytes),'KEY_RECORD_ENCODING');
  return restore(record,role,pin);
}
export async function proveWindowsSignerV1(role,challenge,record,artifacts) {
  const key=await installed(role,record.keys[role].spkiSha256);
  return proveSpecialistPossessionV1(role,challenge,record,artifacts,key);
}
export async function signWindowsSpecialistReviewV1(core,expected,reviewerSpkiSha256) {
  return signSpecialistReviewV1(core,expected,await installed('reviewer',reviewerSpkiSha256));
}

// The custodian initiates separate probes against the protected handoff and
// final file. A response proves possession, never OS identity or permission.
function readbackBytes(c) {
  const {role,stage,spkiSha256,depositSha256,issuedAt,nonce}=c;
  const now=Date.now();
  requireState(roles.includes(role) && ['staged','installed'].includes(stage)
    && [spkiSha256,depositSha256,nonce].every(s=>typeof s==='string' && /^[0-9a-f]{64}$/.test(s))
    && Number.isSafeInteger(issuedAt) && issuedAt<=now && now-issuedAt<300000,'READBACK_SCOPE_INVALID');
  return Buffer.from('stephanos.windows-signer-readback.v1\0'+
    JSON.stringify([role,stage,spkiSha256,depositSha256,issuedAt,nonce]));
}
export function beginWindowsSignerReadbackV1(role,stage,publicPem,spkiSha256,depositSha256) {
  requireState(typeof publicPem==='string' && publicPem.length<=1024 &&
    publicPem.startsWith('-----BEGIN PUBLIC KEY-----'),'PUBLIC_KEY_REQUIRED');
  const pub=createPublicKey(publicPem);
  requireState(pub.asymmetricKeyType==='ed25519' && pub.export({type:'spki',format:'pem'})===publicPem &&
    digest(pub.export({type:'spki',format:'der'}))===spkiSha256,'READBACK_PIN_MISMATCH');
  const challenge=Object.freeze({role,stage,spkiSha256,depositSha256,issuedAt:Date.now(),nonce:randomBytes(32).toString('hex')});
  readbackBytes(challenge);
  let used=false;
  return Object.freeze({challenge,finish(signatureBase64){
    requireState(!used,'READBACK_ALREADY_USED');
    used=true;
    const message=readbackBytes(challenge);
    requireState(verify(null,message,pub,decode(signatureBase64,64)),'READBACK_NOT_VERIFIED');
    return Object.freeze({role,stage,spkiSha256,depositSha256,challenge,signatureBase64,
      proofSha256:digest(Buffer.concat([message,decode(signatureBase64,64)])),
      possessionVerified:true,identityVerified:false,qualified:false,enrolled:false});
  }});
}
export async function answerWindowsSignerReadbackV1(request) {
  const challenge=Object.freeze({...request});
  readbackBytes(challenge);
  const key=await installed(challenge.role,challenge.spkiSha256,
    challenge.stage==='staged'?'staged':'read',challenge.depositSha256);
  return Buffer.from(await subtle.sign('Ed25519',key,readbackBytes(challenge))).toString('base64');
}
