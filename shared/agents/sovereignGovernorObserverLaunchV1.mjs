// #1574 / #2961. One attended action behind the existing owner-authenticated,
// expiring mailbox and its durable request ledger. No command or path input.
// The interactive caller stays limited. Only the #3824 observer gets UAC.
// The scheduled watchdog remains the sole recovery owner.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve, win32 } from 'node:path';
import { createBattleBridgeMinimalChildEnvironment } from './battleBridgeExecutionBoundaryV1.mjs';

export const GOVERNOR_OBSERVER_ACTION = 'governor-observer';
const witness = 'scripts/windows/GovernorSessionZeroWitnessV1.cs';
const digest = 'd63a775e2daa9af4a007be9ee65c50a271f268774c0d77d0dfa5da99bc3bc3a9';
const fields = ['schemaVersion','requestId','operation','repository','issueNumber','branch',
  'operatorApproval','expectedHead','expiresAt','remoteAction'];
const root = 'C:\\Windows\\System32';
const powershell = root + '\\WindowsPowerShell\\v1.0\\powershell.exe';
const git = 'C:\\Program Files\\Git\\cmd\\git.exe';
const hash = value => createHash('sha256').update(value).digest('hex');

export function observerCommandValid(c, now = Date.now()) {
  if(typeof c?.expiresAt !== 'string') return false;
  const until = Date.parse(c.expiresAt);
  return !!c && Object.keys(c).length === fields.length && fields.every(k=>Object.hasOwn(c,k)) &&
    c.schemaVersion === 'stephanos.battle-bridge-github-command.v1' &&
    c.operation === 'RUN_SOVEREIGN_COMMANDER_REMOTE_ACTION' &&
    c.repository === 'Cheekyfellastef/stephan-os' && c.issueNumber === 3552 &&
    c.branch === 'main' && c.operatorApproval === 'operator-approved' &&
    c.remoteAction === GOVERNOR_OBSERVER_ACTION && typeof c.requestId === 'string' &&
    /^governor-observer-[a-z0-9-]{8,60}$/.test(c.requestId) &&
    typeof c.expectedHead === 'string' && /^[0-9a-f]{40}$/.test(c.expectedHead) &&
    Number.isSafeInteger(now) && until > now + 190000 && until <= now + 900000 &&
    new Date(until).toISOString() === c.expiresAt;
}

// These are constant instructions, not a file loaded from a writable checkout.
// The only substitution is a locally generated numeric consent deadline.
// Read the observer once and compile only the bytes verified inside UAC.
// No profile, PATH lookup, project file, external build targets or response file.
const elevated = String.raw`
$ErrorActionPreference='Stop'
function Assert-Time {if([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() -ge DEADLINE){exit 42}}
Assert-Time
$id=[Security.Principal.WindowsIdentity]::GetCurrent()
if(!([Security.Principal.WindowsPrincipal]::new($id)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)){exit 43}
if(![Environment]::UserInteractive -or ![Environment]::Is64BitProcess -or [Diagnostics.Process]::GetCurrentProcess().SessionId -eq 0){exit 43}
$PSModuleAutoLoadingPreference='None'
[Environment]::CurrentDirectory='C:\Windows\System32'
$homePath=[Environment]::GetFolderPath([Environment+SpecialFolder]::UserProfile)
$source=[IO.Path]::Combine($homePath,'Documents\GitHub\stephan-os\scripts\windows\GovernorSessionZeroWitnessV1.cs')
$info=[IO.FileInfo]::new($source)
if(!$info.Exists -or $info.Length -gt 16384 -or ($info.Attributes -band [IO.FileAttributes]::ReparsePoint)){exit 44}
$bytes=[Text.Encoding]::UTF8.GetBytes([IO.File]::ReadAllText($source).Replace([Environment]::NewLine,[string][char]10))
$sha=[BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($bytes)).Replace('-','')
if($sha -ne 'WITNESS_DIGEST'){exit 44}
$dir='C:\Program Files\StephanosGovernorCheck-'+[Guid]::NewGuid().ToString('N')
if([IO.Directory]::Exists($dir)){exit 45}
$null=[IO.Directory]::CreateDirectory($dir)
try {
  $env:TEMP=$dir
  $env:TMP=$dir
  $env:LIB=''
  $env:PATH='C:\Windows\System32;C:\Windows'
  $src=$dir+'\observer.cs'
  $exe=$dir+'\observer.exe'
  [IO.File]::WriteAllBytes($src,$bytes)
  $fx='C:\Windows\Microsoft.NET\Framework64\v4.0.30319\'
  & ($fx+'csc.exe') /nologo /noconfig /nostdlib+ /platform:x64 ('/r:'+$fx+'mscorlib.dll') ('/r:'+$fx+'System.dll') ('/r:'+$fx+'System.Core.dll') ('/r:'+$fx+'System.Management.dll') ('/out:'+$exe) $src
  if($LASTEXITCODE -ne 0){exit 45}
  Assert-Time
  & $exe
  if($LASTEXITCODE -ne 0){exit 46}
} finally {
  [IO.File]::Delete($dir+'\observer.exe')
  [IO.File]::Delete($dir+'\observer.cs')
  [IO.Directory]::Delete($dir)
}
exit 0
`.trim().replace('WITNESS_DIGEST',digest);

export function governorConsentProgram(deadline) {
  if(!Number.isSafeInteger(deadline) || deadline<=0) throw Error('CLOCK');
  const fixed = elevated.replace('DEADLINE',String(deadline)).replaceAll("'","''");
  return String.raw`
$ErrorActionPreference='Stop'
$id=[Security.Principal.WindowsIdentity]::GetCurrent()
if(([Security.Principal.WindowsPrincipal]::new($id)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator) -or !$id.User.IsAccountSid() -or ![Environment]::UserInteractive -or ![Environment]::Is64BitProcess -or [Diagnostics.Process]::GetCurrentProcess().SessionId -eq 0){exit 40}
$start=[Diagnostics.ProcessStartInfo]::new()
$start.FileName='C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe'
$start.WorkingDirectory='C:\Windows\System32'
$start.UseShellExecute=$true
$start.Verb='runas'
$start.Arguments='-NoProfile -NonInteractive -Command "FIXED_BODY"'
try {$job=[Diagnostics.Process]::Start($start)} catch {exit 41}
if(!$job){exit 41}
try {
  if(!$job.WaitForExit(200000)){exit 47}
  exit $job.ExitCode
} finally {$job.Dispose()}
`.replace('FIXED_BODY',()=>fixed);
}

const reasons = Object.freeze({
  40:'NORMAL_INTERACTIVE_SESSION_REQUIRED',41:'WINDOWS_CONSENT_UNAVAILABLE',
  42:'CONSENT_WINDOW_EXPIRED',43:'INTERACTIVE_ADMIN_REQUIRED',44:'SOURCE_MISMATCH',
  45:'COMPILATION_FAILED',46:'OBSERVATION_FAILED',47:'EXIT_UNPROVEN',
});
const held = reason => Object.freeze({ok:false,verdict:'BLOCKED',
  remoteAction:GOVERNOR_OBSERVER_ACTION,blocker:'GOVERNOR_OBSERVER_'+reason,
  publicReceiptSafe:true,secretMaterialReturned:false});

export function launchGovernorObserver(c) {
  if(!observerCommandValid(c)) return held('REQUEST_INVALID');
  if(process.platform!=='win32' || process.arch!=='x64') return held('WINDOWS_X64_REQUIRED');
  try {
    const repo = resolve(process.env.USERPROFILE,'Documents','GitHub','stephan-os');
    if(win32.resolve(repo)!==repo || !/^C:\\Users\\[^\\]+\\Documents\\GitHub\\stephan-os$/i.test(repo)) return held('ROOT_INVALID');
    const env=createBattleBridgeMinimalChildEnvironment(process.env,{git:true});
    const readGit=args=>{
      const r=spawnSync(git,['-C',repo,...args],{cwd:root,env,encoding:'utf8',shell:false,timeout:4000,maxBuffer:4096});
      if(r.status!==0 || r.signal || r.error) throw Error('GIT');
      return r.stdout.trim();
    };
    function exact() {
      return readGit(['branch','--show-current'])==='main' && readGit(['rev-parse','HEAD'])===c.expectedHead &&
        readGit(['rev-parse','HEAD:'+witness])==='b8f9e3aa3e8014c935b03b0c93c69efb5dda8402' &&
        readGit(['rev-parse','HEAD:scripts/windows/run-sovereign-commander-hidden.ps1'])==='799e082af3e7dc4095cbe4645375915cc2e767a7' &&
        readGit(['rev-parse','HEAD:scripts/windows/run-vr-resource-governor.ps1'])==='0836554fa91c899ba289de4cf30c385f969766ea' &&
        readGit(['status','--porcelain','--',witness,'scripts/windows/run-sovereign-commander-hidden.ps1',
          'scripts/windows/run-vr-resource-governor.ps1','shared/agents/sovereignCommanderRemoteMailboxV1.mjs',
          'shared/agents/sovereignGovernorObserverLaunchV1.mjs'])==='' &&
        hash(readFileSync(resolve(repo,witness),'utf8').replaceAll('\r\n','\n'))===digest;
    }
    if(!exact() || !observerCommandValid(c)) return held('SOURCE_OR_CLOCK_CHANGED');
    const before=Date.now();
    const r=spawnSync(powershell,['-NoProfile','-NonInteractive','-Command',governorConsentProgram(before+60000)],
      {cwd:root,env:createBattleBridgeMinimalChildEnvironment(process.env),shell:false,timeout:210000,maxBuffer:4096});
    if(r.error || r.signal || !Number.isInteger(r.status)) return held('EXIT_UNPROVEN');
    if(r.status!==0) return held(reasons[r.status] || 'LAUNCH_FAILED');
    if(Date.now()-before<120000 || Date.now()>=Date.parse(c.expiresAt) || !exact()) return held('COMPLETION_UNPROVEN');
    const result=Object.freeze({ok:true,remoteAction:GOVERNOR_OBSERVER_ACTION,sourceHead:c.expectedHead,
      finalVerdict:'GOVERNOR_OBSERVER_WINDOW_COMPLETED',governorRecoveryProven:false,
      proofHash:hash(JSON.stringify([c.requestId,c.expectedHead,digest,before,r.status])),
      arbitraryShellAllowed:false,sourceMutationAllowed:false,pcRestartAuthority:false,
      vendorMeterRequired:false,publicReceiptSafe:true,secretMaterialReturned:false});
    return Object.freeze({...result,verdict:'COMMAND_EXECUTION_COMPLETE',operation:c.operation,requestId:c.requestId,result});
  } catch {return held('EXECUTION_UNPROVEN')}
}
