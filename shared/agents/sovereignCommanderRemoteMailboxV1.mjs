import { projectSovereignCapabilityCatalogTruth } from './sovereignCommanderCapabilityParityV1.mjs';
import { SPATIAL_PREPARE_ACTION, parseSpatialPreparationOutputV1 } from './sovereignSpatialWorkspaceV1.mjs';
import { createHash } from 'node:crypto';
import { types as uiHealthTypes } from 'node:util';
import { projectMaintenanceCustodyVisibilityV1, maintenanceCustodyVisibilityLightV1 } from './maintenanceCustodyVisibilityV1.mjs';
import { parseWindowsCalibrationRemoteV1 } from './sovereignWindowsCalibrationRemoteV1.mjs';
import { validateSovereignWindowsReviewIdentityV1 } from './sovereignCommanderV1.mjs';
import { realpathSync, readFileSync, existsSync, lstatSync, opendirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { resolve, win32 } from 'node:path';
import { ensureSovereignCommanderRuntime } from '../../scripts/sovereign-commander-ignition-autoheal.mjs';
import { CANONICAL_CONTROLLER_FLEET } from './controllerFleetTelemetryV1.mjs';
import { inspectOriginalSourceCustodyCensusV1 } from './originalSourceCustodyInspectionV1.mjs';
import { projectOriginalR7WitnessCommissioningAuditV1 } from './originalR7WitnessCommissioningAuditV1.mjs';
import { parseRescueIslandBoundaryStdoutV1, parseRescueIslandBoundaryHeldStdoutV1 } from './rescueIslandBoundaryReceiptV1.mjs';
import { SOVEREIGN_MAINTENANCE_OWNER_VERSION, SOVEREIGN_MAINTENANCE_CUSTODY_BLOCKER, readSovereignMaintenanceTerminalReceiptV1,
  sovereignMaintenanceCustodyUnprovenV1 } from './sovereignMaintenanceAdmissionV1.mjs';
import {
  captureCoreRepairContinuationV1, captureCoreRepairContinuationStatusV1,
  captureCoreRepairStatusRequestV1, captureCoreRepairPrepareRequestV1, sameCoreRepairContinuationV1,
} from './sovereignMaintenanceAdmissionV1.mjs';
import { FLEET_SUPERVISOR_ACTION, projectFleetSupervisorReceiptV1 } from './sovereignCommanderFleetGoalSupervisorReceiptV1.mjs';
import { battleBridgeCanonicalRepositoryArgs, createBattleBridgeMinimalChildEnvironment, inspectBattleBridgeGitTopology, resolveBattleBridgeGitExecution, validateBattleBridgeLocalGitConfiguration } from './battleBridgeExecutionBoundaryV1.mjs';

const UI_HEALTH_SNAPSHOT_ACTION = 'ui-health-snapshot';

export const SOVEREIGN_COMMANDER_REMOTE_OPERATION = 'RUN_SOVEREIGN_COMMANDER_REMOTE_ACTION';
export const SOVEREIGN_COMMANDER_REMOTE_PLAN_MAX_STEPS = 6;
// #1574 / #2961. One attended action behind the existing owner-authenticated,
// expiring mailbox and its durable request ledger. No command or path input.
// The interactive caller stays limited. Only the #3824 observer gets UAC.
// The scheduled watchdog remains the sole recovery owner.

const GOVERNOR_OBSERVER_ACTION = 'governor-observer';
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
        readGit(['rev-parse','HEAD:scripts/windows/run-sovereign-commander-hidden.ps1'])==='e0f1987953a1cd52d48d58f6ad924010e74b6a4e' &&
        readGit(['rev-parse','HEAD:scripts/windows/run-vr-resource-governor.ps1'])==='d2785d3cb20d8faae659d8746cdbf31596460f87' &&
        readGit(['status','--porcelain','--',witness,'scripts/windows/run-sovereign-commander-hidden.ps1',
          'scripts/windows/run-vr-resource-governor.ps1','shared/agents/sovereignCommanderRemoteMailboxV1.mjs',
          'shared/agents/battleBridgeExecutionBoundaryV1.mjs'])==='' &&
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

// #2961. Only the locally reviewed daemon can leave this machine. The
// authenticated mailbox owns replay protection. Protected merge stays separate.
const PRESERVE_DAEMON = 'preserve-core-daemon';
const daemonPath = 'scripts/stephanos-core-daemon.mjs';
const daemonBaseBlob = 'edbe1141971c041f0c9dc011f872c4e630047a5c';
function daemonRequestValid(c, now = Date.now()) {
  if (c?.remoteAction !== PRESERVE_DAEMON || typeof c.requestId !== 'string' ||
      !/^preserve-core-daemon-[a-z0-9-]{8,60}$/.test(c.requestId)) return false;
  return observerCommandValid({ ...c, remoteAction: GOVERNOR_OBSERVER_ACTION,
    requestId: 'governor-observer-' + c.requestId.slice('preserve-core-daemon-'.length) }, now);
}

const daemonBlob = bytes => createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex');
export function daemonReviewPreview(base, candidate) {
  if (typeof base !== 'string' || typeof candidate !== 'string' ||
      base === candidate || candidate.length > 100000 || !candidate.endsWith('\n') ||
      /[\x00-\x08\x0b-\x1f\x7f-\x9f\u2028\u2029\p{Cf}]/u.test(candidate)) return null;
  const a = base.split('\n'), b = candidate.split('\n');
  if (a.length > 2000 || b.length > 2000) return null;
  const table = Array.from({length:a.length+1}, () => new Uint16Array(b.length+1));
  for (let i=a.length-1;i>=0;i--) for (let j=b.length-1;j>=0;j--)
    table[i][j] = a[i]===b[j] ? table[i+1][j+1]+1 : Math.max(table[i+1][j],table[i][j+1]);
  const lines = [], added = [];
  for (let i=0,j=0;i<a.length || j<b.length;) {
    if (i<a.length && j<b.length && a[i]===b[j]) { i++; j++; continue; }
    if (j===b.length || (i<a.length && table[i+1][j]>=table[i][j+1])) {
      lines.push('- '+(i+1)+'  '+a[i++]);
    } else {
      added.push(b[j]);
      lines.push('+ '+(j+1)+'  '+b[j++]);
    }
  }
  if (!added.length || lines.length>120 || lines.some(l=>l.length>500) ||
      /(?:private key|bearer\s|password|api[_-]?key|secret|token|authorization|[A-Za-z0-9+/_=-]{48,}|[A-Z]:\\Users\\|updatedAtUtc\s*[:=].*new Date.*governor)/i.test(added.join('\n'))) return null;
  const preview = lines.join('\r\n');
  return preview.length<=16000 ? preview : null;
}

const daemonDialog = String.raw`
$ErrorActionPreference='Stop'
if(-not [Environment]::UserInteractive -or (Get-Process -Id $PID).SessionId -eq 0){exit 2}
$principal = [Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
if($principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)){exit 2}
Add-Type -AssemblyName System.Windows.Forms
$view=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd()))
$form=New-Object Windows.Forms.Form
$form.Text='Stephanos | Review core daemon changes before public release'
$form.Width=940
$form.Height=660
$form.StartPosition='CenterScreen'
$form.ShowInTaskbar=$true
$form.TopMost=$true
$form.WindowState='Normal'
$box=New-Object Windows.Forms.TextBox
$box.Multiline=$true
$box.ReadOnly=$true
$box.ScrollBars='Vertical'
$box.Dock='Fill'
$box.Text=$view
$buttons=New-Object Windows.Forms.FlowLayoutPanel
$buttons.Dock='Bottom'
$buttons.Height=54
$cancel=New-Object Windows.Forms.Button
$cancel.Text='Cancel'
$cancel.DialogResult='Cancel'
$publish=New-Object Windows.Forms.Button
$publish.AutoSize=$true
$publish.Text='I reviewed the changes. Publish only this file to a public GitHub branch'
$publish.DialogResult='OK'
$buttons.Controls.Add($cancel)
$buttons.Controls.Add($publish)
$form.Controls.Add($box)
$form.Controls.Add($buttons)
$form.CancelButton=$cancel
$form.ActiveControl=$cancel
$form.Add_Shown({
  $form.BringToFront()
  $form.Activate()
  [void]$cancel.Focus()
})
$clock=New-Object Windows.Forms.Timer
$clock.Interval=90000
$clock.Add_Tick({$form.Close()})
$clock.Start()
try {if($form.ShowDialog() -ne 'OK'){exit 3}} finally {$clock.Dispose();$form.Dispose()}
exit 0
`;

function preserveCoreDaemon(c) {
  const held = reason => Object.freeze({ok:false, verdict:'BLOCKED', operation:c.operation,
    requestId:c.requestId, blocker:'DAEMON_PRESERVATION_'+reason});
  if (process.platform!=='win32' || !daemonRequestValid(c)) return held('NOT_ADMITTED');
  let phase='SOURCE_UNPROVEN';
  try {
    const repo=resolve(process.env.USERPROFILE,'Documents','GitHub','stephan-os');
    if (!/^C:\\Users\\[^\\]+\\Documents\\GitHub\\stephan-os$/i.test(repo)) return held('ROOT_INVALID');
    const env=createBattleBridgeMinimalChildEnvironment(process.env);
    const gitEnv=createBattleBridgeMinimalChildEnvironment(process.env,{git:true});
    const run=(exe,args,input='',timeout=9000)=>{
      if (Date.now()+timeout>=Date.parse(c.expiresAt)) throw Error();
      const r=spawnSync(exe,args,{input,cwd:root,env:exe===git?gitEnv:env,
        timeout,maxBuffer:1024*1024,windowsHide:exe!==powershell,shell:false});
      if (r.status!==0 || r.error || r.signal) throw Error();
      return r.stdout;
    };
    const readGit=args=>run(git,['-C',repo,...args]);
    const api=(path,body)=>JSON.parse(run('C:\\Program Files\\GitHub CLI\\gh.exe',
      ['api','--hostname','github.com','repos/Cheekyfellastef/stephan-os/'+path,
        ...(body?['--method','POST','--input','-']:[])],body?JSON.stringify(body):'').toString());
    const main=c.expectedHead;
    const base=readGit(['cat-file','blob',main+':'+daemonPath]);
    if (daemonBlob(base)!==daemonBaseBlob) return held('BASE_CHANGED');
    const read=()=>{
      for (const path of [resolve(repo,'..','..','..'),resolve(repo,'..','..'),resolve(repo,'..'),repo,resolve(repo,'scripts')]) {
        const d=lstatSync(path);
        if (!d.isDirectory() || d.isSymbolicLink() || realpathSync.native(path)!==path) throw Error();
      }
      const path=resolve(repo,daemonPath);
      const st=lstatSync(path);
      if (!st.isFile() || st.nlink!==1 || st.size>110000 || realpathSync.native(path)!==path) throw Error();
      const bytes=readFileSync(path);
      if (!Buffer.from(bytes.toString()).equals(bytes)) throw Error();
      if (readGit(['symbolic-ref','HEAD']).toString().trim()!=='refs/heads/main' ||
          readGit(['rev-parse','HEAD']).toString().trim()!==main ||
          readGit(['ls-files','--stage','--',daemonPath]).toString()!=='100644 '+daemonBaseBlob+' 0\t'+daemonPath+'\n') throw Error();
      return bytes.toString().replaceAll('\r\n','\n');
    };
    const candidate=read(), preview=daemonReviewPreview(base.toString(),candidate);
    if (!preview) return held('DIFF_NOT_ELIGIBLE');
    const blob=daemonBlob(Buffer.from(candidate)), branch='repair/2961-core-'+blob;
    const check=()=>{
      if (read()!==candidate || api('git/ref/heads/main').object.sha!==main) throw Error();
    };
    check();
    if (api('git/matching-refs/heads/'+branch).length!==0) return held('BRANCH_EXISTS');
    const display=['Cheekyfellastef/stephan-os (PUBLIC)',daemonPath,'Base '+main,
      'Candidate '+blob,'Cancel if any private data, unrelated changes or artificial freshness edits appear.',
      'No merge, restart or local checkout change.','',preview].join('\r\n');
    phase='LOCAL_REVIEW_NOT_CONFIRMED';
    run(powershell,['-NoProfile','-NonInteractive','-STA','-Command',daemonDialog],
      Buffer.from(display).toString('base64'),100000);
    phase='SOURCE_CHANGED';
    check();
    const parent=api('git/commits/'+main);
    if (parent.sha!==main || !SHA_PATTERN.test(parent.tree.sha)) throw Error();
    phase='PUBLICATION_UNPROVEN';
    const tree=api('git/trees',{base_tree:parent.tree.sha,
      tree:[{path:daemonPath,mode:'100644',type:'blob',content:candidate}]});
    if (!SHA_PATTERN.test(tree.sha) || tree.sha===parent.tree.sha) throw Error();
    const commit=api('git/commits',{tree:tree.sha,parents:[main],message:'Preserve reviewed Battle Bridge daemon edits (#2961)'});
    if (!SHA_PATTERN.test(commit.sha) || commit.tree.sha!==tree.sha || commit.parents.length!==1 ||
        commit.parents[0].sha!==main || api('contents/'+daemonPath+'?ref='+commit.sha).sha!==blob) throw Error();
    check();
    phase='BRANCH_OUTCOME_UNKNOWN';
    const ref=api('git/refs',{ref:'refs/heads/'+branch,sha:commit.sha});
    if (ref.ref!=='refs/heads/'+branch || ref.object.sha!==commit.sha ||
        api('git/ref/heads/'+branch).object.sha!==commit.sha) throw Error();
    return Object.freeze({ok:true,verdict:'COMMAND_EXECUTION_COMPLETE',operation:c.operation,requestId:c.requestId,
      result:{ok:true,remoteAction:PRESERVE_DAEMON,sourceHead:main,finalVerdict:'DAEMON_REVIEW_BRANCH_PRESERVED',
        proofHash:hash(JSON.stringify([c.requestId,main,blob,commit.sha])),publicReceiptSafe:true,
        vendorMeterRequired:false,mergeAuthority:false,sourceMutationAllowed:false,secretMaterialReturned:false}});
  } catch {return held(phase);}
}

export const SOVEREIGN_COMMANDER_REMOTE_ACTIONS = Object.freeze([
  GOVERNOR_OBSERVER_ACTION,
  PRESERVE_DAEMON,
  'status',
  'private-mcp-parity-proof',
  'search-project',
  'battle-bridge-status',
  'battle-bridge-observe',
  'diagnose-ignition',
  'original-source-custody-census',
  'original-r7-witness-readiness',
  'meter-status',
  'controller-lane-status',
  'visibility-snapshot',
  'inspect-canonical-git-worktree-config',
  'repair-canonical-git-worktree-config',
  'rescue-island-readonly-boundary',
  'cpu-pressure-snapshot',
  UI_HEALTH_SNAPSHOT_ACTION,
  'publish-controller-activity',
  'repair-ui-4173',
  'install-openclaw-history-reader',
  'reviewer-install-preflight',
  SPATIAL_PREPARE_ACTION,
  'restart-stephanos-runtime',
  'status-recovery-mesh',
  'status-worker-watchdog',
  'status-stephanos-core-daemon',
  'sovereign-windows-reviewer-calibration',
  'qwen35-canary',
  'vr-resource-governor',
  'gaming-resource-status',
  'gaming-resource-prepare',
  'starfield-vr-resource-preflight',
  'gaming-resource-cancel-prepare',
  'gaming-resource-auto',
  'gaming-resource-force-on',
  'gaming-resource-force-off',
  'gaming-resource-acceptance',
  'vr-virtual-airlink-acceptance',
  'starfield-vr-performance-diagnosis',
  'report-starfield-vr-telemetry',
  'starfield-vr-telemetry-refresh',
  'starfield-vr-telemetry-archive',
  'ignite-stephanos',
  'repair-battle-bridge',
  'repair-control-plane',
  'goal-discovery-heartbeat',
  'fleet-goal-supervisor',
  'start-mission-orchestrator-worker',
  'status-mission-orchestrator-worker',
  'start-stephanos-backend',
  'status-stephanos-backend',
  'status-openclaw-whatsapp',
  'repair-openclaw-ignite',
  'repair-openclaw-stack',
  'repair-openclaw-standalone',
  'repair-openclaw-local',
  'repair-openclaw-chat-tunnel',
  'repair-goal-builder-flow',
  'repair-stephanos',
  'prove-vr-atlas-runtime',
  'prove-flywheel-runtime',
  'observe-open-stephanos-tabs',
  'prove-stephanos-ai-commander',
  'reconcile-remote-commander-parity',
  'sync-vr-reference-sources',
  'preservation-converge-pr-branch',
]);

export function strictNativeFailureExitStatusV1(value) {
  return typeof value === 'number' && Number.isSafeInteger(value) ? value : null;
}

const SHA_PATTERN = /^[0-9a-f]{40}$/i;
const PROOF_HASH_PATTERN = /^[0-9a-f]{64}$/i;
const ALLOWED_FIELDS = new Set([
  'schemaVersion',
  'requestId',
  'operation',
  'repository',
  'issueNumber',
  'branch',
  'operatorApproval',
  'expectedHead',
  'expiresAt',
  'remoteAction',
  'remotePlan',
  'searchQuery',
  'searchMaxResults',
  'telemetryOffset',
  'telemetryLimit',
  'targetPrNumber',
  'targetBranch',
  'targetHead',
  'controllerActivity',
  'reviewIdentity',
]);
const GIT = 'C:\\Program Files\\Git\\cmd\\git.exe';
const CPU_SNAPSHOT_POWERSHELL = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
const CPU_SNAPSHOT_SCRIPT = 'scripts/windows/read-battle-bridge-cpu-pressure.ps1';
const UI_HEALTH_SNAPSHOT_SOURCE = 'shared/agents/sovereignCommanderUiHealthSnapshotV1.mjs';
const ORIGINAL_CUSTODY_CENSUS_SCRIPT = 'scripts/windows/inspect-original-source-custody-readonly.ps1';
const ORIGINAL_R7_READINESS_SCRIPT = 'scripts/windows/inspect-original-r7-witness-readiness-readonly.ps1';
const HEALTH_URL = 'http://127.0.0.1:18791/health';
const MCP_URL = 'http://127.0.0.1:18791/mcp';
const PROTOCOL_VERSION = '2025-11-25';
export const SOVEREIGN_COMMANDER_REMOTE_NETWORK_TIMEOUT_MS = 210_000;
export const SOVEREIGN_COMMANDER_REMOTE_REPAIR_NETWORK_TIMEOUT_MS = 240_000;
export const SOVEREIGN_SPATIAL_PREPARE_NETWORK_TIMEOUT_MS = 300_000;
// Keep multi-step mailbox work comfortably inside the parent outbox guard's
// 15-minute child lifetime so a slow plan returns a terminal receipt instead
// of being killed by the guard with its ACCEPTED command still unresolved.
export const SOVEREIGN_COMMANDER_REMOTE_PLAN_TOTAL_TIMEOUT_MS = 480_000;
const SOVEREIGN_COMMANDER_REMOTE_NETWORK_TIMEOUT_MAX_MS = 300_000;
const REMOTE_SEARCH_QUERY = /^[A-Za-z0-9_.:/#@() +\-]{1,160}$/;

const CANONICAL_CONTROLLER_IDS = new Set(CANONICAL_CONTROLLER_FLEET.map(({ controllerId }) => controllerId));
const CONTROLLER_ACTIVITY_EXECUTION_STATES = new Set([
  'RUNNING', 'ACTIVE', 'READY', 'IDLE', 'BLOCKED', 'WAITING', 'SAFE_HOLD', 'FAILED',
]);

function validateRemoteControllerActivity(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return fail('SOVEREIGN_COMMANDER_REMOTE_CONTROLLER_ACTIVITY_INVALID', { requested: true });
  }
  let serialized = '';
  try { serialized = JSON.stringify(value); } catch {}
  if (!serialized || Buffer.byteLength(serialized, 'utf8') > 32_000) {
    return fail('SOVEREIGN_COMMANDER_REMOTE_CONTROLLER_ACTIVITY_TOO_LARGE', { requested: true });
  }
  if (value.schemaVersion !== 'stephanos.sovereign-controller-activity-publish.v1') {
    return fail('SOVEREIGN_COMMANDER_REMOTE_CONTROLLER_ACTIVITY_SCHEMA_INVALID', { requested: true });
  }
  if (typeof value.controllerId !== 'string') {
    return fail('SOVEREIGN_COMMANDER_REMOTE_CONTROLLER_ACTIVITY_CONTROLLER_INVALID', { requested: true });
  }
  const controllerId = text(value.controllerId);
  if (!CANONICAL_CONTROLLER_IDS.has(controllerId)) {
    return fail('SOVEREIGN_COMMANDER_REMOTE_CONTROLLER_ACTIVITY_CONTROLLER_INVALID', { requested: true });
  }
  if (typeof value.runId !== 'string') {
    return fail('SOVEREIGN_COMMANDER_REMOTE_CONTROLLER_ACTIVITY_RUN_INVALID', { requested: true });
  }
  const runId = text(value.runId);
  if (!/^[A-Za-z0-9._-]{1,80}$/.test(runId)) {
    return fail('SOVEREIGN_COMMANDER_REMOTE_CONTROLLER_ACTIVITY_RUN_INVALID', { requested: true });
  }
  if (typeof value.observedEnabled !== 'boolean') {
    return fail('SOVEREIGN_COMMANDER_REMOTE_CONTROLLER_ACTIVITY_ENABLEMENT_INVALID', { requested: true });
  }
  if (typeof value.executionState !== 'string') {
    return fail('SOVEREIGN_COMMANDER_REMOTE_CONTROLLER_ACTIVITY_STATE_INVALID', { requested: true });
  }
  const executionState = text(value.executionState).toUpperCase();
  if (!CONTROLLER_ACTIVITY_EXECUTION_STATES.has(executionState)) {
    return fail('SOVEREIGN_COMMANDER_REMOTE_CONTROLLER_ACTIVITY_STATE_INVALID', { requested: true });
  }
  // Some canonical controller prompts report active/parked lane *counts* in the
  // legacy activeLanes/parkedLanes fields. Preserve that truth as bounded count-only
  // telemetry while keeping lane identity arrays empty. Material lanes and proof refs
  // remain identity/proof-bearing arrays and never gain synthetic entries.
  const normalized = { ...value };
  for (const [key, countKey] of [['activeLanes', 'activeLaneCount'], ['parkedLanes', 'parkedLaneCount']]) {
    const candidate = normalized[key];
    const legacyCountCandidate = typeof candidate === 'number'
      ? candidate
      : (typeof candidate === 'string' && /^[0-9]+$/.test(candidate.trim()) ? Number(candidate) : null);
    if (Number.isSafeInteger(legacyCountCandidate) && legacyCountCandidate >= 0 && legacyCountCandidate <= 15) {
      if (normalized[countKey] !== undefined && normalized[countKey] !== legacyCountCandidate) {
        return fail('SOVEREIGN_COMMANDER_REMOTE_CONTROLLER_ACTIVITY_COUNT_INVALID', { requested: true });
      }
      normalized[countKey] = legacyCountCandidate;
      normalized[key] = [];
    }
  }
  for (const key of ['materialLanes', 'proofRefs']) {
    if (normalized[key] === 0) normalized[key] = [];
  }
  const boundedArray = (items, max) => items === undefined || (Array.isArray(items) && items.length <= max);
  if (!boundedArray(normalized.activeLanes, 15)
    || !boundedArray(normalized.parkedLanes, 15)
    || !boundedArray(normalized.materialLanes, 15)
    || !boundedArray(normalized.proofRefs, 20)) {
    return fail('SOVEREIGN_COMMANDER_REMOTE_CONTROLLER_ACTIVITY_ARRAY_INVALID', { requested: true });
  }
  const laneCounts = [normalized.activeLaneCount, normalized.parkedLaneCount].filter((item) => item !== undefined);
  if (laneCounts.some((item) => !Number.isSafeInteger(item) || item < 0 || item > 15)) {
    return fail('SOVEREIGN_COMMANDER_REMOTE_CONTROLLER_ACTIVITY_COUNT_INVALID', { requested: true });
  }
  const materialActionsSucceeded = normalized.materialActionsSucceeded === undefined
    ? 0 : normalized.materialActionsSucceeded;
  if (!Number.isSafeInteger(materialActionsSucceeded)
    || materialActionsSucceeded < 0 || materialActionsSucceeded > 100_000) {
    return fail('SOVEREIGN_COMMANDER_REMOTE_CONTROLLER_ACTIVITY_COUNT_INVALID', { requested: true });
  }
  const materialLaneCount = Array.isArray(normalized.materialLanes) ? normalized.materialLanes.length : 0;
  const proofRefCount = Array.isArray(normalized.proofRefs) ? normalized.proofRefs.length : 0;
  if ((materialActionsSucceeded > 0 || materialLaneCount > 0) && proofRefCount === 0) {
    return fail('SOVEREIGN_COMMANDER_REMOTE_CONTROLLER_ACTIVITY_MATERIAL_PROOF_REQUIRED', { requested: true });
  }
  const counts = [
    value.materialActionsSucceeded, value.goalsAdvanced, value.sourceChanges,
    value.reviewsAdvanced, value.mergesCompleted, value.safeEligibleWorkRemaining,
  ].filter((item) => item !== undefined);
  if (counts.some((item) => !Number.isSafeInteger(item) || item < 0 || item > 100_000)) {
    return fail('SOVEREIGN_COMMANDER_REMOTE_CONTROLLER_ACTIVITY_COUNT_INVALID', { requested: true });
  }
  // Outcome counters are completed-material claims, not status-only telemetry.
  // They must not bypass proof by reporting zero material actions and lanes.
  const materialOutcomeClaimed = ['goalsAdvanced', 'sourceChanges', 'reviewsAdvanced', 'mergesCompleted']
    .some((key) => (normalized[key] ?? 0) > 0);
  if (materialOutcomeClaimed && materialActionsSucceeded === 0 && materialLaneCount === 0) {
    return fail('SOVEREIGN_COMMANDER_REMOTE_CONTROLLER_ACTIVITY_MATERIAL_PROOF_REQUIRED', { requested: true });
  }
  return Object.freeze({
    ok: true,
    controllerActivity: Object.freeze({ ...normalized, controllerId, runId, executionState }),
  });
}

function text(value) {
  return String(value ?? '').trim();
}

function fail(blocker, details = {}) {
  return Object.freeze({ ok: false, verdict: 'BLOCKED', blocker, ...details });
}

/**
 * Publish only typed, bounded non-secret truth from the already local-only
 * Sovereign HTTP /health guardian. A healthy MCP connection does not prove
 * that the unattended repair cycle is running or repairing anything.
 */
export function projectSovereignContinuousRepairGuardianStatus(raw) {
  const value = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
  const count = (item) => Number.isSafeInteger(item) && item >= 0 && item <= 1_000_000_000
    ? item : null;
  const stamp = (item) => typeof item === 'string'
    && item.length <= 40 && Number.isFinite(Date.parse(item))
    ? new Date(item).toISOString() : '';
  const verdict = (item) => typeof item === 'string'
    && /^[A-Z0-9][A-Z0-9._:-]{0,159}$/.test(item) ? item : '';
  const available = value !== null && typeof value.enabled === 'boolean';
  const enabled = available ? value.enabled : null;
  const running = available && typeof value.running === 'boolean' ? value.running : null;
  const scheduled = available && typeof value.scheduled === 'boolean' ? value.scheduled : null;
  const cycleCount = available ? count(value.cycleCount) : null;
  const successCount = available ? count(value.successCount) : null;
  const failureCount = available ? count(value.failureCount) : null;
  const lastOk = available && typeof value.lastOk === 'boolean' ? value.lastOk : null;
  return Object.freeze({
    available,
    enabled,
    running,
    scheduled,
    cycleCount,
    successCount,
    failureCount,
    lastStartedAtUtc: available ? stamp(value.lastStartedAtUtc) : '',
    lastCompletedAtUtc: available ? stamp(value.lastCompletedAtUtc) : '',
    lastOk,
    lastBlocker: available ? verdict(value.lastBlocker) : '',
    lastFinalVerdict: available ? verdict(value.lastFinalVerdict) : '',
    loopState: !available ? 'UNKNOWN'
      : enabled === false ? 'DISABLED'
      : cycleCount === null || running === null || scheduled === null ? 'UNKNOWN'
      : cycleCount === 0 ? 'AWAITING_FIRST_CYCLE'
      : running === false && scheduled === false ? 'NOT_SCHEDULED'
      : 'CYCLES_OBSERVED',
    // Loop execution and even reported successful maintenance must not be
    // conflated with a real source edit, protected merge and live proof.
    autonomousMaterialRepairProven: false,
    readOnly: true,
    secretMaterialReturned: false,
  });
}

function sovereignCommanderCompletionEnvelope(call = {}) {
  const result = call?.body?.result;
  if (result?.isError === true) return {};
  let candidate = result?.structuredContent;
  for (let depth = 0; depth < 4; depth += 1) {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return {};
    const proofHash = text(candidate.proofHash).toLowerCase();
    if (
      candidate.ok === true
      && candidate.finalVerdict === 'SOVEREIGN_COMMANDER_COMMAND_COMPLETED'
      && PROOF_HASH_PATTERN.test(proofHash)
    ) {
      return candidate;
    }
    candidate = candidate.structuredContent;
  }
  return {};
}

function mcpStructuredPayload(call = {}) {
  const envelope = sovereignCommanderCompletionEnvelope(call);
  const nested = envelope?.structuredContent;
  if (!nested || typeof nested !== 'object' || Array.isArray(nested)) return {};
  return nested;
}

function fixedRepositoryRoot(env = process.env) {
  const profile = text(env.USERPROFILE) || homedir();
  return resolve(profile, 'Documents', 'GitHub', 'stephan-os');
}

function fixedTokenPath(env = process.env) {
  const profile = text(env.USERPROFILE) || homedir();
  return resolve(profile, 'Documents', 'OpenClaw-Standalone', 'mission-runner', 'keys', 'sovereign-commander-token.txt');
}

function run(spawnSyncFn, executable, args, options = {}) {
  const result = spawnSyncFn(executable, args, {
    encoding: 'utf8',
    shell: false,
    windowsHide: true,
    timeout: options.timeout || 30_000,
    maxBuffer: 256 * 1024,
    ...options,
  });
  return Object.freeze({
    ok: !result?.error && result?.status === 0,
    status: Number.isInteger(result?.status) ? result.status : null,
    stdout: String(result?.stdout || ''),
    stderr: String(result?.stderr || ''),
  });
}

function boundedRemoteNetworkTimeoutMs(value, fallbackMs = SOVEREIGN_COMMANDER_REMOTE_NETWORK_TIMEOUT_MS) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 1 && parsed <= SOVEREIGN_COMMANDER_REMOTE_NETWORK_TIMEOUT_MAX_MS
    ? parsed
    : fallbackMs;
}

// Bounded repair actions may need Commander to be revived before opening an MCP
// session. Use the existing guarded, fixed-capability ignition preflight only;
// read-only/status commands never gain service-recycle authority.
const COMMANDER_RUNTIME_PREFLIGHT_ACTIONS = new Set([
  'repair-stephanos',
  'repair-goal-builder-flow',
  'fleet-goal-supervisor',
]);

function sovereignCommanderRepairEnvelopeRequired(command = {}) {
  const actions = [
    text(command?.remoteAction),
    ...(Array.isArray(command?.remotePlan) ? command.remotePlan.map((value) => text(value)) : []),
  ];
  return actions.some((actionId) => COMMANDER_RUNTIME_PREFLIGHT_ACTIONS.has(actionId));
}

export function sovereignCommanderRemoteNetworkTimeoutMs(command = {}, requestedTimeoutMs) {
  const fallbackMs = [SPATIAL_PREPARE_ACTION, 'reviewer-install-preflight', 'install-openclaw-history-reader'].includes(command.remoteAction)
    ? SOVEREIGN_SPATIAL_PREPARE_NETWORK_TIMEOUT_MS
    : sovereignCommanderRepairEnvelopeRequired(command)
      ? SOVEREIGN_COMMANDER_REMOTE_REPAIR_NETWORK_TIMEOUT_MS
      : SOVEREIGN_COMMANDER_REMOTE_NETWORK_TIMEOUT_MS;
  return boundedRemoteNetworkTimeoutMs(requestedTimeoutMs, fallbackMs);
}

export function sovereignCommanderRemotePlanStepTimeoutMs({
  startedAtMs,
  nowMs,
  perCallTimeoutMs,
} = {}) {
  const started = Number(startedAtMs);
  const observed = Number(nowMs);
  if (!Number.isFinite(started) || !Number.isFinite(observed) || observed < started) return 0;
  const remaining = Math.floor((started + SOVEREIGN_COMMANDER_REMOTE_PLAN_TOTAL_TIMEOUT_MS) - observed);
  if (remaining <= 0) return 0;
  return Math.min(boundedRemoteNetworkTimeoutMs(perCallTimeoutMs), remaining);
}

async function settleWithinDeadline(promise, timeoutMs) {
  const parsedTimeoutMs = Number(timeoutMs);
  const bounded = Number.isSafeInteger(parsedTimeoutMs)
    && parsedTimeoutMs >= 1
    && parsedTimeoutMs <= SOVEREIGN_COMMANDER_REMOTE_PLAN_TOTAL_TIMEOUT_MS
    ? parsedTimeoutMs
    : SOVEREIGN_COMMANDER_REMOTE_NETWORK_TIMEOUT_MS;
  let timer = null;
  try {
    return await Promise.race([
      Promise.resolve(promise).then(
        (value) => Object.freeze({ timedOut: false, value }),
        (error) => Object.freeze({ timedOut: false, error }),
      ),
      new Promise((resolvePromise) => {
        timer = setTimeout(
          () => resolvePromise(Object.freeze({ timedOut: true, value: null })),
          bounded,
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function fetchTextWithDeadline(fetchFn, url, options = {}, timeoutMs = SOVEREIGN_COMMANDER_REMOTE_NETWORK_TIMEOUT_MS) {
  const controller = new AbortController();
  const deadlineMs = boundedRemoteNetworkTimeoutMs(timeoutMs);
  let timer = null;
  try {
    // AbortSignal alone is advisory: a broken/custom transport or its body
    // reader can ignore it and strand an ACCEPTED mailbox child until the
    // outbox guard kills it. Race the *whole* request including response.text.
    // Timeout does NOT prove remote cancellation and never permits replay.
    return await Promise.race([
      Promise.resolve().then(async () => {
        const response = await fetchFn(url, { ...options, signal: controller.signal });
        const bodyText = await response.text();
        return Object.freeze({ response, bodyText });
      }),
      new Promise((_resolve, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          const error = new Error('SOVEREIGN_COMMANDER_REMOTE_TRANSPORT_DEADLINE_EXCEEDED');
          error.name = 'AbortError';
          error.code = 'ABORT_ERR';
          reject(error);
        }, deadlineMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function postMcp(fetchFn, token, message, sessionId = '', timeoutMs = SOVEREIGN_COMMANDER_REMOTE_NETWORK_TIMEOUT_MS) {
  const headers = {
    authorization: `Bearer ${token}`,
    'content-type': 'application/json',
  };
  if (sessionId) headers['mcp-session-id'] = sessionId;
  let response;
  let bodyText = '';
  try {
    const exchange = await fetchTextWithDeadline(fetchFn, MCP_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify(message),
    }, timeoutMs);
    response = exchange.response;
    bodyText = exchange.bodyText;
  } catch (error) {
    return Object.freeze({
      ok: false,
      status: 0,
      sessionId: '',
      body: null,
      transportTimedOut: error?.name === 'AbortError' || error?.code === 'ABORT_ERR',
    });
  }
  let body = null;
  try { body = bodyText ? JSON.parse(bodyText) : null; } catch {}
  return Object.freeze({
    ok: response.ok,
    status: response.status,
    sessionId: text(response.headers?.get?.('mcp-session-id')),
    body,
    transportTimedOut: false,
  });
}

// A parsed health rejection occurs before credentials or any MCP POST. Preserve
// that local fact in process memory only; it is not an authenticated owner
// refusal and cannot be reconstructed from a blocker, JSON or a saved receipt.
const maintenancePreDispatchRefusals = new WeakMap();
function maintenanceProtocolRefusal(request) {
  const blocked = fail('SOVEREIGN_MAINTENANCE_OWNER_PROTOCOL_REQUIRED');
  if (request && typeof request === 'object' && !Array.isArray(request)
    && Object.isFrozen(request) && request.arguments && Object.isFrozen(request.arguments)
    && SOVEREIGN_COMMANDER_REMOTE_ACTIONS.includes(request.actionId)
    && request.arguments.actionId === request.actionId) {
    maintenancePreDispatchRefusals.set(blocked, Object.freeze({ request, actionId: request.actionId }));
  }
  return blocked;
}

export function consumeSovereignMaintenancePreDispatchRefusalV1(blocked, request) {
  const binding = maintenancePreDispatchRefusals.get(blocked);
  maintenancePreDispatchRefusals.delete(blocked);
  return Boolean(binding && binding.request === request && binding.actionId === request.actionId
    && request.arguments.actionId === binding.actionId
    && blocked.ok === false && blocked.blocker === 'SOVEREIGN_MAINTENANCE_OWNER_PROTOCOL_REQUIRED');
}

// Private local callers reuse the existing bounded authenticated MCP transport.
// No health snapshot grants admission, no local child fallback, and no attempt
// to start/recycle an unavailable owner is permitted on this delegation path.
function captureCorrelatedMaintenanceRequest(request) {
  try {
    if (!request || typeof request !== 'object' || Array.isArray(request)
      || Object.getPrototypeOf(request) !== Object.prototype) return null;
    const keys = Reflect.ownKeys(request);
    if (keys.some(key => !['actionId', 'arguments', 'timeoutMs', 'coreContinuation'].includes(key))
      || !['actionId', 'arguments', 'coreContinuation'].every(key => Object.hasOwn(request, key))
      || keys.some(key => !Object.hasOwn(Object.getOwnPropertyDescriptor(request, key), 'value'))) return null;
    const coreContinuation = captureCoreRepairContinuationV1(request.coreContinuation);
    const args = request.arguments;
    if (!coreContinuation || request.actionId !== coreContinuation.actionId
      || !args || typeof args !== 'object' || Object.getPrototypeOf(args) !== Object.prototype
      || Reflect.ownKeys(args).length !== 1
      || Object.getOwnPropertyDescriptor(args, 'actionId')?.value !== coreContinuation.actionId
      || (Object.hasOwn(request, 'timeoutMs') && (!Number.isSafeInteger(request.timeoutMs)
        || request.timeoutMs < 1 || request.timeoutMs > 270_000))) return null;
    return Object.freeze({ actionId: coreContinuation.actionId,
      arguments: Object.freeze({ actionId: coreContinuation.actionId }), coreContinuation,
      ...(Object.hasOwn(request, 'timeoutMs') ? { timeoutMs: request.timeoutMs } : {}) });
  } catch { return null; }
}

export async function callSovereignMaintenanceOwnerV1(request, options = {}) {
  const correlated = request && typeof request === 'object' && 'coreContinuation' in request;
  const captured = correlated ? captureCorrelatedMaintenanceRequest(request) : null;
  if (correlated && !captured) return fail('SOVEREIGN_CORE_REPAIR_CORRELATION_INVALID');
  // Snapshot the closed original identity before transport awaits. Legacy
  // callers retain their existing request object and protocol refusal witness.
  const executionRequest = captured || request;
  const fetchFn = options.fetchFn || globalThis.fetch;
  const readFileFn = options.readFileFn || readFile;
  let token = '', sessionId = '';
  try {
    const healthExchange = await fetchTextWithDeadline(fetchFn, HEALTH_URL + '?view=protocol', { method: 'GET' }, 3_000);
    const health = JSON.parse(healthExchange.bodyText || 'null');
    if (!healthExchange.response.ok || health?.ok !== true || health.service !== 'stephanos-sovereign-commander'
        || health.observationScope !== 'TRANSPORT_PROTOCOL_ONLY' || health.maintenanceAdmissionProven !== false
        || health.maintenanceOwnerAdmissionVersion !== SOVEREIGN_MAINTENANCE_OWNER_VERSION) {
      return maintenanceProtocolRefusal(request);
    }
    token = text(await readFileFn(fixedTokenPath(options.env || process.env), 'utf8'));
    if (token.length < 32) return fail('SOVEREIGN_MAINTENANCE_OWNER_TOKEN_UNAVAILABLE');
    const init = await postMcp(fetchFn, token, { jsonrpc: '2.0', id: 1, method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'sovereign-existing-owner-delegation', version: '1' } } }, '', 3_000);
    if (!init.ok || !init.sessionId || init.body?.error) return fail('SOVEREIGN_MAINTENANCE_OWNER_INITIALIZE_FAILED');
    sessionId = init.sessionId;
    const initialized = await postMcp(fetchFn, token, { jsonrpc: '2.0', method: 'notifications/initialized' }, init.sessionId, 3_000);
    const listed = await postMcp(fetchFn, token, { jsonrpc: '2.0', id: 2, method: 'tools/list' }, init.sessionId, 3_000);
    if (!initialized.ok || !listed.ok || !listed.body?.result?.tools?.some(tool => tool.name === 'maintenance_action')) {
      return fail('SOVEREIGN_MAINTENANCE_OWNER_TOOL_UNAVAILABLE');
    }
    if (captured) {
      // A legacy MCP accepts unknown maintenance fields and generates a new
      // session identity. Never send a correlated executable POST until this
      // same authenticated session proves the new protocol and the original
      // durable PREPARED tuple. The owner still revalidates its native CAS.
      const tools = listed.body.result.tools;
      if (!['maintenance_request_status', 'maintenance_request_prepare']
        .every(name => tools.some(tool => tool.name === name)))
        return fail('SOVEREIGN_CORE_REPAIR_OWNER_PROTOCOL_REQUIRED');
      const observed = await postMcp(fetchFn, token, { jsonrpc: '2.0', id: 3, method: 'tools/call',
        params: { name: 'maintenance_request_status', arguments: { continuation: captured.coreContinuation } } },
      sessionId, 15_000);
      const status = observed.ok && !observed.body?.error
        ? captureCoreRepairContinuationStatusV1(observed.body?.result?.structuredContent) : null;
      if (!status || !sameCoreRepairContinuationV1(status.continuation, captured.coreContinuation))
        return fail('SOVEREIGN_CORE_REPAIR_OWNER_PROTOCOL_REQUIRED');
      if (status.state !== 'PREPARED' || status.sameRequestDeliveryAllowed !== true
        || status.historyAuthenticated !== true || status.observerSourceHead !== captured.coreContinuation.sourceHead)
        return fail('SOVEREIGN_CORE_REPAIR_ORIGINAL_REQUEST_NOT_PREPARED', { coreRequestStatus: status });
    }
    const timeoutMs = Number.isSafeInteger(executionRequest.timeoutMs) ? Math.min(285_000, executionRequest.timeoutMs + 15_000) : 285_000;
    const called = await postMcp(fetchFn, token, { jsonrpc: '2.0', id: captured ? 4 : 3, method: 'tools/call',
      params: { name: 'maintenance_action', arguments: { ...executionRequest.arguments, actionId: executionRequest.actionId,
        ...(captured ? { coreContinuation: captured.coreContinuation } : {}) } } }, init.sessionId, timeoutMs);
    const result = called.body?.result?.structuredContent;
    const coreRequestStatus = captured ? captureCoreRepairContinuationStatusV1(result?.coreRequestStatus) : null;
    if (!called.ok || !result || result.command?.plan?.processId !== executionRequest.actionId
      || (captured && (result.command.commandId !== captured.coreContinuation.requestId
        || result.command.missionId !== captured.coreContinuation.missionId
        || !sameCoreRepairContinuationV1(result.coreContinuation, captured.coreContinuation)
        || !coreRequestStatus
        || !sameCoreRepairContinuationV1(coreRequestStatus.continuation, captured.coreContinuation)))) {
      return fail('SOVEREIGN_MAINTENANCE_OWNER_RECEIPT_INVALID');
    }
    if (result.ok === true) {
      const expected = createHash('sha256').update(JSON.stringify({ commandId: result.command.commandId,
        missionId: result.command.missionId, operation: result.command.operation, plan: result.command.plan,
        contentText: result.contentText, structuredContent: result.structuredContent })).digest('hex');
      if (result.finalVerdict !== 'SOVEREIGN_COMMANDER_COMMAND_COMPLETED' || result.proofHash !== expected) {
        return fail('SOVEREIGN_MAINTENANCE_OWNER_RECEIPT_INVALID');
      }
    }
    return captured ? Object.freeze({ ...result, coreContinuation: captured.coreContinuation, coreRequestStatus }) : result;
  } catch { return fail('SOVEREIGN_MAINTENANCE_OWNER_UNAVAILABLE'); }
  finally {
    if (sessionId && token) {
      try { await fetchTextWithDeadline(fetchFn, MCP_URL, { method: 'DELETE', headers: {
        authorization: `Bearer ${token}`, 'mcp-session-id': sessionId,
      } }, 3_000); } catch {}
    }
  }
}

// A separate fixed observation reuses the same authenticated owner transport.
// It never invokes maintenance_action, restarts the owner, reserves custody,
// retries a delivery or treats a latest IDLE health projection as history.
async function exchangeCoreMaintenanceRequest(request, options, toolName) {
  const query = (toolName === 'maintenance_request_prepare'
    ? captureCoreRepairPrepareRequestV1 : captureCoreRepairStatusRequestV1)(request);
  if (!query)
    return fail('SOVEREIGN_MAINTENANCE_REQUEST_STATUS_ARGUMENTS_INVALID');
  const fetchFn = options.fetchFn || globalThis.fetch;
  const readFileFn = options.readFileFn || readFile;
  let token = '', sessionId = '';
  try {
    const exchange = await fetchTextWithDeadline(fetchFn, HEALTH_URL + '?view=protocol', { method: 'GET' }, 3_000);
    const health = JSON.parse(exchange.bodyText || 'null');
    if (!exchange.response.ok || health?.ok !== true || health.service !== 'stephanos-sovereign-commander'
      || health.observationScope !== 'TRANSPORT_PROTOCOL_ONLY' || health.maintenanceAdmissionProven !== false
      || health.maintenanceOwnerAdmissionVersion !== SOVEREIGN_MAINTENANCE_OWNER_VERSION)
      return fail('SOVEREIGN_MAINTENANCE_REQUEST_STATUS_PROTOCOL_REQUIRED');
    token = text(await readFileFn(fixedTokenPath(options.env || process.env), 'utf8'));
    if (token.length < 32) return fail('SOVEREIGN_MAINTENANCE_REQUEST_STATUS_TOKEN_UNAVAILABLE');
    const init = await postMcp(fetchFn, token, { jsonrpc: '2.0', id: 1, method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {},
        clientInfo: { name: 'sovereign-original-core-request-observer', version: '1' } } }, '', 3_000);
    if (!init.ok || !init.sessionId || init.body?.error)
      return fail('SOVEREIGN_MAINTENANCE_REQUEST_STATUS_INITIALIZE_FAILED');
    sessionId = init.sessionId;
    const initialized = await postMcp(fetchFn, token, { jsonrpc: '2.0', method: 'notifications/initialized' }, sessionId, 3_000);
    const listed = await postMcp(fetchFn, token, { jsonrpc: '2.0', id: 2, method: 'tools/list' }, sessionId, 3_000);
    if (!initialized.ok || !listed.ok
      || !listed.body?.result?.tools?.some(tool => tool.name === toolName))
      return fail('SOVEREIGN_MAINTENANCE_REQUEST_STATUS_TOOL_UNAVAILABLE');
    const called = await postMcp(fetchFn, token, { jsonrpc: '2.0', id: 3, method: 'tools/call',
      params: { name: toolName, arguments: query } }, sessionId, 15_000);
    const status = called.ok && !called.body?.error
      ? captureCoreRepairContinuationStatusV1(called.body?.result?.structuredContent) : null;
    if (!status || (query.continuation && !sameCoreRepairContinuationV1(query.continuation, status.continuation)))
      return fail('SOVEREIGN_MAINTENANCE_REQUEST_STATUS_RECEIPT_INVALID');
    return status;
  } catch { return fail('SOVEREIGN_MAINTENANCE_REQUEST_STATUS_UNAVAILABLE'); }
  finally {
    if (sessionId && token) {
      try { await fetchTextWithDeadline(fetchFn, MCP_URL, { method: 'DELETE', headers: {
        authorization: `Bearer ${token}`, 'mcp-session-id': sessionId,
      } }, 3_000); } catch {}
    }
  }
}

export async function querySovereignMaintenanceRequestStatusV1(request = {}, options = {}) {
  return exchangeCoreMaintenanceRequest(request, options, 'maintenance_request_status');
}

// Preparation is the existing owner's fixed metadata CAS, separate from its
// executable endpoint. The caller cannot choose a tool, payload or native path.
export async function prepareSovereignMaintenanceRequestV1(request, options = {}) {
  return exchangeCoreMaintenanceRequest(request, options, 'maintenance_request_prepare');
}

function safeAiCommanderAcceptanceProjection(value = {}, processId = '') {
  if (processId !== 'prove-stephanos-ai-commander') return null;
  const raw = String(value?.structuredContent?.stdout || '');
  const marker = 'SOVEREIGN_COMMANDER_AI_CHAT_ACCEPTANCE_RESULT=';
  const line = raw.split(/\r?\n/).find((entry) => entry.startsWith(marker));
  let observed = null;
  try { observed = line ? JSON.parse(line.slice(marker.length)) : null; } catch {}
  if (!observed || typeof observed !== 'object' || Array.isArray(observed)) return null;
  const proofHash = text(observed.proofHash).toLowerCase();
  const { proofHash: _claimedProofHash, ...signed } = observed;
  const computedProofHash = createHash('sha256').update(JSON.stringify(signed)).digest('hex');
  const passed = observed.ok === true;
  const expectedVerdict = passed
    ? 'STEPHANOS_AI_COMMANDER_TOOL_CALL_PROVEN'
    : 'STEPHANOS_AI_COMMANDER_TOOL_CALL_BLOCKED';
  const blocker = text(observed.blocker);
  const typedBlocker = [
    'AI_COMMANDER_CHAT_ENDPOINT_UNAVAILABLE',
    'AI_COMMANDER_CHAT_RESPONSE_TOO_LARGE',
    'AI_COMMANDER_CHAT_TOOL_CALL_NOT_PROVEN',
    'AI_COMMANDER_TOOL_GUARDRAILS_NOT_PROVEN',
    'AI_COMMANDER_HEALTH_OBSERVED_BUT_HELD',
    'AI_COMMANDER_CHAT_REQUEST_FAILED',
  ].includes(blocker) || /^AI_COMMANDER_CHAT_HTTP_(?:4\d\d|5\d\d)$/.test(blocker);
  if (observed.schemaVersion !== 'stephanos.sovereign-ai-commander-acceptance.v1'
    || observed.finalVerdict !== expectedVerdict
    || observed.readOnly !== true || observed.localLoopbackOnly !== true
    || observed.remoteCommanderRequired !== false
    || observed.arbitraryShellAllowed !== false
    || observed.sourceMutationAllowed !== false || observed.mergeAuthority !== false
    || observed.coreAwakeProven !== false || observed.physicalWorkerPickupProven !== false
    || typeof observed.toolCalled !== 'boolean'
    || typeof observed.healthAvailable !== 'boolean'
    || !['system', 'UNKNOWN'].includes(observed.backendRoute)
    || !(observed.guardianCycleCount === null
      || (Number.isSafeInteger(observed.guardianCycleCount)
        && observed.guardianCycleCount >= 0 && observed.guardianCycleCount <= 1_000_000))
    || (passed && (!observed.toolCalled || !observed.healthAvailable || observed.backendRoute !== 'system' || blocker))
    || (!passed && !typedBlocker)
    || !PROOF_HASH_PATTERN.test(proofHash)
    || proofHash !== computedProofHash) return null;
  return Object.freeze({
    schemaVersion: 'stephanos.sovereign-ai-commander-acceptance.v1',
    ok: passed,
    toolCalled: observed.toolCalled,
    healthAvailable: observed.healthAvailable,
    guardianCycleCount: observed.guardianCycleCount,
    backendRoute: observed.backendRoute,
    blocker: passed ? '' : blocker,
    proofHash,
    finalVerdict: expectedVerdict,
    readOnly: true, localLoopbackOnly: true,
    remoteCommanderRequired: false,
    arbitraryShellAllowed: false, sourceMutationAllowed: false,
    mergeAuthority: false, coreAwakeProven: false, physicalWorkerPickupProven: false,
  });
}

export function safeBrowserObservationProjection(value = {}, processId = '') {
  if (processId !== 'observe-open-stephanos-tabs') return null;
  const stdout = String(value?.structuredContent?.stdout || '');
  const line = stdout.split(/\r?\n/).find((entry) => entry.startsWith('SOVEREIGN_BROWSER_OBSERVATION_RESULT='));
  let observed;
  try { observed = JSON.parse(line.slice('SOVEREIGN_BROWSER_OBSERVATION_RESULT='.length)); } catch { return null; }
  if (observed?.schemaVersion !== 'stephanos.sovereign-browser-observation.v1'
    || observed.readOnly !== true || observed.observationOnly !== true
    || observed.servedHeadVerified !== false || observed.functionalAcceptanceVerified !== false
    || !['BROWSER_OBSERVATION_CAPTURED', 'BROWSER_OBSERVATION_DIAGNOSTIC', 'BROWSER_OBSERVATION_PARTIAL', 'BROWSER_OBSERVATION_BLOCKED'].includes(observed.finalVerdict)) return null;
  const count = (number) => Number.isSafeInteger(number) && number >= 0 && number <= 8 ? number : null;
  const blocker = text(observed.blocker);
  const observedAtUtc = text(observed.observedAtUtc);
  const evidenceHash = text(observed.evidenceHash).toLowerCase();
  return Object.freeze({
    schemaVersion: 'stephanos.sovereign-browser-observation.v1',
    ok: browserObservationCompleteForAction(observed),
    finalVerdict: observed.finalVerdict,
    blocker: /^[A-Z0-9_]{0,96}$/.test(blocker) ? blocker : '',
    observedAtUtc: browserObservationTimestampValid(observedAtUtc) ? observedAtUtc : '',
    connectedTabCount: count(observed.connectedTabCount),
    admittedTabCount: count(observed.admittedTabCount),
    observedTabCount: count(observed.observedTabCount),
    screenshotCount: count(observed.screenshotCount),
    diagnosticTabCount: count(observed.diagnosticTabCount),
    evidenceHash: PROOF_HASH_PATTERN.test(evidenceHash) ? evidenceHash : '',
    observationOnly: true,
    servedHeadVerified: false,
    functionalAcceptanceVerified: false,
    readOnly: true,
  });
}

function safeRuntimeProofProjection(value = {}, processId = '') {
  const proofContract = processId === 'prove-vr-atlas-runtime'
    ? Object.freeze({
      marker: 'SOVEREIGN_COMMANDER_UI_RUNTIME_PROOF_RESULT=',
      profile: 'vr-atlas-status-pills',
      verdicts: Object.freeze(['VR_ATLAS_RUNTIME_PROOF_PASS', 'VR_ATLAS_RUNTIME_PROOF_BLOCKED']),
    })
    : processId === 'prove-flywheel-runtime'
      ? Object.freeze({
        marker: 'SOVEREIGN_COMMANDER_FLYWHEEL_RUNTIME_PROOF_RESULT=',
        profile: 'flywheel-live-feed',
        verdicts: Object.freeze(['FLYWHEEL_RUNTIME_PROOF_PASS', 'FLYWHEEL_RUNTIME_PROOF_BLOCKED']),
      })
      : null;
  if (!proofContract) return null;
  const stdout = String(value?.structuredContent?.stdout || '');
  const line = stdout.split(/\r?\n/).find((entry) => entry.startsWith(proofContract.marker));
  if (!line) return null;
  let proof = null;
  try { proof = JSON.parse(line.slice(proofContract.marker.length)); } catch {}
  if (!proof || typeof proof !== 'object' || Array.isArray(proof)) return null;
  const sourceHead = text(proof.sourceHead).toLowerCase();
  const evidenceHash = text(proof.evidenceHash).toLowerCase();
  const screenshotSha256 = text(proof.screenshotSha256).toLowerCase();
  const profile = text(proof.profile);
  const finalVerdict = text(proof.finalVerdict);
  const blocker = text(proof.blocker || (Array.isArray(proof.blockers) ? proof.blockers[0] : ''));
  const safeCount = (value, max = 10_000) => {
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) && parsed >= 0 && parsed <= max ? parsed : null;
  };
  const feedState = text(proof?.feed?.state).toLowerCase();
  const browserLiveState = text(proof?.browser?.liveState).toLowerCase();
  const browserLiveLabel = text(proof?.browser?.liveLabel).toUpperCase();
  return Object.freeze({
    profile: profile === proofContract.profile ? profile : '',
    ok: proof.ok === true,
    sourceHead: SHA_PATTERN.test(sourceHead) ? sourceHead : '',
    exactHeadProofOk: proof.exactHeadProofOk === true,
    finalVerdict: proofContract.verdicts.includes(finalVerdict) ? finalVerdict : '',
    evidenceHash: PROOF_HASH_PATTERN.test(evidenceHash) ? evidenceHash : '',
    screenshotSha256: PROOF_HASH_PATTERN.test(screenshotSha256) ? screenshotSha256 : '',
    pillCount: safeCount(proof.pillCount),
    atlasEvidencePanelReady: proof.evidencePanelReady === true,
    atlasCorpusCount: safeCount(proof.corpusCount),
    atlasCorrelationCount: safeCount(proof.correlationCount),
    atlasResearchAgentActionPresent: Boolean(text(proof.agentAction)),
    feedState: ['ready', 'stale'].includes(feedState) ? feedState : '',
    routeResponseMs: safeCount(proof?.feed?.responseMs, 60_000),
    goalCount: safeCount(proof?.feed?.goalCount, 1_000_000),
    eventCount: safeCount(proof?.feed?.eventCount, 1_000_000),
    starfieldSeedPlanted: proof?.feed?.starfieldSeedPlanted === true,
    browserLiveState: ['ready', 'stale'].includes(browserLiveState) ? browserLiveState : '',
    browserLiveLabel: ['LIVE', 'STALE'].includes(browserLiveLabel) ? browserLiveLabel : '',
    backendUnreachableVisible: proof?.browser?.backendUnreachableVisible === true,
    seedVisible: proof?.browser?.seedVisible === true,
    consoleErrorCount: safeCount(proof.consoleErrorCount),
    pageErrorCount: safeCount(proof.pageErrorCount),
    screenshotCaptured: Boolean(proof.screenshotPath),
    receiptCaptured: Boolean(proof.receiptPath),
    blocker: /^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/.test(blocker) ? blocker : '',
  });
}

function browserObservationTimestampValid(value) {
  return typeof value === 'string'
    && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)
    && Number.isFinite(Date.parse(value))
    && new Date(value).toISOString() === value;
}

export function browserObservationCompleteForAction(proof = null) {
  const common = proof?.ok === true
    && proof?.schemaVersion === 'stephanos.sovereign-browser-observation.v1'
    && proof?.readOnly === true
    && proof?.observationOnly === true
    && proof?.servedHeadVerified === false
    && proof?.functionalAcceptanceVerified === false
    && typeof proof?.evidenceHash === 'string' && /^[a-f0-9]{64}$/.test(proof.evidenceHash)
    && browserObservationTimestampValid(proof?.observedAtUtc)
    && (proof?.blocker === undefined || proof.blocker === '')
    && Number.isSafeInteger(proof?.diagnosticTabCount)
    && proof.diagnosticTabCount >= 1 && proof.diagnosticTabCount <= 8
    && proof?.connectedTabCount === proof.diagnosticTabCount
    && proof?.admittedTabCount === proof.diagnosticTabCount;
  // Match the fixed native host: one admitted foreground screenshot or a scan
  // with no screenshots. Every reported tab count remains required evidence.
  const visual = proof?.finalVerdict === 'BROWSER_OBSERVATION_CAPTURED'
    && proof?.observedTabCount === 1
    && proof?.screenshotCount === 1;
  const diagnostic = proof?.finalVerdict === 'BROWSER_OBSERVATION_DIAGNOSTIC'
    && proof?.observedTabCount === 0
    && proof?.screenshotCount === 0;
  return common && (visual || diagnostic);
}

function runtimeProofCompleteForAction(actionId = '', proof = null, expectedHead = '') {
  const common = proof?.ok === true
    && proof?.exactHeadProofOk === true
    && proof?.sourceHead === expectedHead
    && PROOF_HASH_PATTERN.test(proof?.evidenceHash || '')
    && PROOF_HASH_PATTERN.test(proof?.screenshotSha256 || '')
    && proof?.screenshotCaptured === true
    && proof?.receiptCaptured === true
    && Number(proof?.consoleErrorCount || 0) === 0
    && Number(proof?.pageErrorCount || 0) === 0;
  if (!common) return false;
  if (actionId === 'prove-vr-atlas-runtime') {
    return proof.profile === 'vr-atlas-status-pills'
      && proof.finalVerdict === 'VR_ATLAS_RUNTIME_PROOF_PASS'
      && Number(proof.pillCount || 0) >= 4;
  }
  if (actionId === 'prove-flywheel-runtime') {
    return proof.profile === 'flywheel-live-feed'
      && proof.finalVerdict === 'FLYWHEEL_RUNTIME_PROOF_PASS'
      && ['ready', 'stale'].includes(proof.feedState)
      && Number.isSafeInteger(proof.routeResponseMs)
      && proof.routeResponseMs <= 10_000
      && proof.starfieldSeedPlanted === true
      && ['ready', 'stale'].includes(proof.browserLiveState)
      && ['LIVE', 'STALE'].includes(proof.browserLiveLabel)
      && proof.backendUnreachableVisible === false
      && proof.seedVisible === true;
  }
  return false;
}

function safeBattleBridgeObservationProjection(value = {}, processId = '') {
  if (processId !== 'battle-bridge-observe') return null;
  const raw = text(value?.structuredContent?.stdout);
  let parsed = null;
  try { parsed = raw ? JSON.parse(raw) : null; } catch {}
  if (!parsed || parsed.schemaVersion !== 'stephanos.battle-bridge-observation.v1') return null;
  if (parsed.ok !== true
    || parsed.readOnly !== true
    || parsed.arbitraryShellAllowed !== false
    || parsed.secretMaterialIncluded !== false
    || parsed.finalVerdict !== 'BATTLE_BRIDGE_OBSERVATION_READY') return null;

  const safeIntegerOrNull = (value, max = Number.MAX_SAFE_INTEGER) => {
    const number = Number(value);
    return Number.isSafeInteger(number) && number >= 0 && number <= max ? number : null;
  };
  const safeModelName = (value) => {
    const candidate = text(value);
    return /^[A-Za-z0-9][A-Za-z0-9._:/+\-]{0,119}$/.test(candidate) ? candidate : '';
  };
  const safeShortText = (value, pattern, max = 80) => {
    const candidate = text(value).slice(0, max);
    return pattern.test(candidate) ? candidate : '';
  };
  const safeModels = (items, loaded = false) => Object.freeze(
    (Array.isArray(items) ? items : []).slice(0, 64).flatMap((model) => {
      const name = safeModelName(model?.name);
      if (!name) return [];
      const common = {
        name,
        sizeBytes: safeIntegerOrNull(model?.sizeBytes),
      };
      return [Object.freeze(loaded ? {
        ...common,
        sizeVramBytes: safeIntegerOrNull(model?.sizeVramBytes),
        contextLength: safeIntegerOrNull(model?.contextLength, 10_000_000),
      } : {
        ...common,
        parameterSize: safeShortText(model?.parameterSize, /^[A-Za-z0-9._+\-]{0,39}$/, 40),
        quantizationLevel: safeShortText(model?.quantizationLevel, /^[A-Za-z0-9._+\-]{0,39}$/, 40),
        family: safeShortText(model?.family, /^[A-Za-z0-9._+\-]{0,79}$/, 80),
      })];
    }),
  );
  const safeBackendConnection = (value, probe) => {
    const identity = value?.backendIdentity;
    const origin = 'https://stephanos-control-tower.timelesspearl.chatgpt.site';
    const observed = probe.reachable && probe.ready && probe.httpStatus >= 200 && probe.httpStatus < 300
      && value?.schemaVersion === 'stephanos.battle-bridge-backend-connection.v1'
      && value?.observed === true
      && value?.healthSchemaVersion === 'stephanos.backend-health.v1'
      && value?.service === 'stephanos-server'
      && identity?.schemaVersion === 'stephanos.backend-runtime-identity.v1'
      && identity?.runtimeId === 'stephanos-battle-bridge-backend'
      && typeof identity?.sourceHead === 'string' && /^[a-f0-9]{40}$/.test(identity.sourceHead)
      && value?.controlTowerOrigin === origin
      && value?.browserAccessProven === false
      && value?.loadedSourceBytesProven === false
      && value?.executionAuthority === false;
    return Object.freeze({
      schemaVersion: 'stephanos.battle-bridge-backend-connection.v1',
      observed,
      healthSchemaVersion: observed ? 'stephanos.backend-health.v1' : '',
      service: observed ? 'stephanos-server' : '',
      backendIdentity: observed ? Object.freeze({
        schemaVersion: 'stephanos.backend-runtime-identity.v1',
        runtimeId: 'stephanos-battle-bridge-backend',
        sourceHead: identity.sourceHead,
      }) : null,
      controlTowerOrigin: origin,
      controlTowerOriginConfigured: observed && typeof value.controlTowerOriginConfigured === 'boolean'
        ? value.controlTowerOriginConfigured : null,
      browserAccessProven: false,
      loadedSourceBytesProven: false,
      executionAuthority: false,
    });
  };
  const safeService = (service = {}, id) => {
    const probe = {
      reachable: service?.reachable === true,
      ready: service?.ready === true,
      httpStatus: safeIntegerOrNull(service?.httpStatus, 599) ?? 0,
    };
    return Object.freeze({ ...probe,
      ...(id === 'backend' ? { connection: safeBackendConnection(
        Number.isInteger(service?.httpStatus) ? service?.connection : null, probe,
      ) } : {}),
    });
  };
  const services = Object.freeze(Object.fromEntries(
    ['ui', 'backend', 'openclaw', 'sovereign-commander', 'ollama']
      .map((id) => [id, safeService(parsed?.services?.[id], id)]),
  ));
  const gpuName = safeShortText(parsed?.gpu?.name, /^[A-Za-z0-9][A-Za-z0-9 ._()+/\-]{0,119}$/, 120);
  const installedModels = safeModels(parsed?.ollama?.installedModels, false);
  const loadedModels = safeModels(parsed?.ollama?.loadedModels, true);
  const installedModelCount = safeIntegerOrNull(parsed?.ollama?.installedModelCount, 10_000) ?? installedModels.length;
  const loadedModelCount = safeIntegerOrNull(parsed?.ollama?.loadedModelCount, 10_000) ?? loadedModels.length;
  const capturedAtUtc = text(parsed.capturedAtUtc);
  const capturedAtValid = capturedAtUtc.length <= 40 && Number.isFinite(Date.parse(capturedAtUtc));

  return Object.freeze({
    schemaVersion: 'stephanos.battle-bridge-observation.v1',
    ok: true,
    capturedAtUtc: capturedAtValid ? capturedAtUtc : '',
    hostRole: parsed.hostRole === 'battle-bridge' ? 'battle-bridge' : '',
    uptimeSeconds: safeIntegerOrNull(parsed.uptimeSeconds),
    memory: Object.freeze({
      totalBytes: safeIntegerOrNull(parsed?.memory?.totalBytes),
      freeBytes: safeIntegerOrNull(parsed?.memory?.freeBytes),
      usedBytes: safeIntegerOrNull(parsed?.memory?.usedBytes),
    }),
    gpu: Object.freeze({
      available: parsed?.gpu?.available === true,
      name: gpuName,
      memoryTotalMiB: safeIntegerOrNull(parsed?.gpu?.memoryTotalMiB, 1_000_000),
      memoryUsedMiB: safeIntegerOrNull(parsed?.gpu?.memoryUsedMiB, 1_000_000),
      memoryFreeMiB: safeIntegerOrNull(parsed?.gpu?.memoryFreeMiB, 1_000_000),
      utilizationGpuPercent: safeIntegerOrNull(parsed?.gpu?.utilizationGpuPercent, 100),
    }),
    ollama: Object.freeze({
      reachable: parsed?.ollama?.reachable === true,
      installedModelCount,
      loadedModelCount,
      installedModelsTruncated: parsed?.ollama?.installedModelsTruncated === true || installedModelCount > installedModels.length,
      loadedModelsTruncated: parsed?.ollama?.loadedModelsTruncated === true || loadedModelCount > loadedModels.length,
      installedModels,
      loadedModels,
    }),
    services,
    readOnly: true,
    arbitraryShellAllowed: false,
    secretMaterialIncluded: false,
    finalVerdict: 'BATTLE_BRIDGE_OBSERVATION_READY',
  });
}


function safeIgnitionDiagnosisProjection(value = {}, processId = '') {
  if (processId !== 'diagnose-ignition') return null;
  const envelope = findMaintenanceExecutionEnvelope(value);
  const stdout = String(envelope?.structuredContent?.stdout || value?.structuredContent?.stdout || '');
  const marker = 'SOVEREIGN_COMMANDER_IGNITION_DIAGNOSIS_RESULT=';
  const line = stdout.split(/\r?\n/).find((entry) => entry.startsWith(marker));
  if (!line) return null;
  let parsed = null;
  try { parsed = JSON.parse(line.slice(marker.length)); } catch {}
  if (!parsed
    || parsed.schemaVersion !== 'stephanos.sovereign-commander-ignition-diagnosis.v1'
    || typeof parsed.ok !== 'boolean'
    || parsed.readOnly !== true
    || parsed.sourceMutationAllowed !== false
    || parsed.arbitraryShellAllowed !== false
    || parsed.mergeAuthority !== false
    || parsed.pcRestartAllowed !== false
    || parsed.rawLogsReturned !== false
    || parsed.rawPathsReturned !== false
    || parsed.secretMaterialIncluded !== false) return null;
  const safeToken = (input, max = 160) => {
    const candidate = text(input).slice(0, max);
    return /^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/.test(candidate) ? candidate : '';
  };
  const safeTime = (input) => {
    const milliseconds = Date.parse(text(input));
    return Number.isFinite(milliseconds) ? new Date(milliseconds).toISOString() : '';
  };
  const safeService = (service = {}, requiredForIgnition = true) => Object.freeze({
    ready: service?.ready === true,
    requiredForIgnition,
  });
  const sourceHead = text(parsed.sourceHead).toLowerCase();
  const nextRepairAction = text(parsed.nextRepairAction);
  const allowedRepair = ['', 'restart-stephanos-runtime', 'repair-ui-4173'];
  if ((sourceHead && !SHA_PATTERN.test(sourceHead))
    || !allowedRepair.includes(nextRepairAction)) return null;
  const phases = Object.freeze((Array.isArray(parsed?.supervisor?.phases) ? parsed.supervisor.phases : [])
    .slice(0, 12).flatMap((phase) => {
      const id = text(phase?.id).slice(0, 80);
      const state = text(phase?.state).toLowerCase();
      if (!id || !['pending','running','ready','degraded','blocked','failed'].includes(state)) return [];
      return [Object.freeze({ id, state, blockerId: safeToken(phase?.blockerId) })];
    }));
  return Object.freeze({
    schemaVersion: parsed.schemaVersion,
    ok: parsed.ok === true,
    observedAtUtc: safeTime(parsed.observedAtUtc),
    sourceHead,
    sourceExact: parsed.sourceExact === true,
    readinessVerdict: safeToken(parsed.readinessVerdict, 80),
    services: Object.freeze({
      backend8787: safeService(parsed?.services?.backend8787),
      stephanosUi4173: safeService(parsed?.services?.stephanosUi4173),
      openClaw18789: safeService(parsed?.services?.openClaw18789, false),
      sharedWorkspace: safeService(parsed?.services?.sharedWorkspace),
    }),
    supervisor: Object.freeze({
      observed: parsed?.supervisor?.observed === true,
      stale: parsed?.supervisor?.stale !== false,
      observedAtUtc: safeTime(parsed?.supervisor?.observedAtUtc),
      currentPhase: text(parsed?.supervisor?.currentPhase).slice(0, 80),
      trafficLight: ['blue','green','amber','red','unknown'].includes(text(parsed?.supervisor?.trafficLight).toLowerCase())
        ? text(parsed?.supervisor?.trafficLight).toLowerCase() : 'unknown',
      blockerId: safeToken(parsed?.supervisor?.blockerId),
      phases,
    }),
    repairRequired: parsed.repairRequired === true,
    autoRepairEligible: parsed.autoRepairEligible === true,
    nextRepairAction,
    blocker: safeToken(parsed.blocker),
    readOnly: true,
    sourceMutationAllowed: false,
    arbitraryShellAllowed: false,
    mergeAuthority: false,
    pcRestartAllowed: false,
    rawLogsReturned: false,
    rawPathsReturned: false,
    secretMaterialIncluded: false,
    finalVerdict: safeToken(parsed.finalVerdict),
  });
}

function safeMeterStatusProjection(value = {}, processId = '') {
  if (processId !== 'meter-status') return null;
  const stdout = String(value?.structuredContent?.stdout || '');
  const marker = 'SOVEREIGN_COMMANDER_METER_STATUS_RESULT=';
  const line = stdout.split(/\r?\n/).find((entry) => entry.startsWith(marker));
  if (!line) return null;
  let parsed = null;
  try { parsed = JSON.parse(line.slice(marker.length)); } catch {}
  if (!parsed
    || parsed.schemaVersion !== 'stephanos.sovereign-meter-status.v1'
    || parsed.ok !== true
    || parsed.readOnly !== true
    || parsed.arbitraryShellAllowed !== false
    || parsed.secretMaterialIncluded !== false
    || parsed.unknownMeansGreen !== false) return null;

  const safePercent = (value) => {
    if (value === null || value === undefined) return null;
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 && number <= 100
      ? Math.round(number * 100) / 100
      : null;
  };
  const safeInteger = (value) => {
    if (value === null || value === undefined) return null;
    const number = Number(value);
    return Number.isSafeInteger(number) && number >= 0 && number <= Number.MAX_SAFE_INTEGER ? number : null;
  };
  const safeTime = (value) => {
    const candidate = text(value);
    const ms = Date.parse(candidate);
    return Number.isFinite(ms) ? new Date(ms).toISOString() : '';
  };
  const safeId = (value) => {
    const candidate = text(value).toLowerCase();
    return /^[a-z0-9][a-z0-9._:-]{0,119}$/.test(candidate) ? candidate : '';
  };
  const meters = Object.freeze((Array.isArray(parsed.meters) ? parsed.meters : [])
    .slice(0, 64)
    .flatMap((meter) => {
      const meterId = safeId(meter?.meterId);
      const provider = safeId(meter?.provider);
      const source = safeId(meter?.source);
      const observationState = text(meter?.observationState).toUpperCase();
      const trafficLight = text(meter?.trafficLight).toUpperCase();
      if (!meterId
        || !provider
        || !source
        || !['CURRENT', 'STALE', 'UNKNOWN'].includes(observationState)
        || !['GREEN', 'AMBER', 'RED', 'GREY'].includes(trafficLight)) return [];
      const availability = text(meter?.availability).toUpperCase().slice(0, 80);
      const truthState = text(meter?.truthState).toUpperCase().slice(0, 80);
      const blocker = text(meter?.blocker).toUpperCase().slice(0, 120);
      return [Object.freeze({
        meterId,
        provider,
        source,
        observationState,
        trafficLight,
        remainingPercent: safePercent(meter?.remainingPercent),
        availability: /^[A-Z0-9._:-]{0,80}$/.test(availability) ? availability : '',
        truthState: /^[A-Z0-9._:-]{0,80}$/.test(truthState) ? truthState : '',
        observedAtUtc: safeTime(meter?.observedAtUtc),
        ageSeconds: safeInteger(meter?.ageSeconds),
        naturalResetAtUtc: safeTime(meter?.naturalResetAtUtc),
        meterTruthUsable: meter?.meterTruthUsable === true,
        observableBySovereign: meter?.observableBySovereign === true,
        limit: safeInteger(meter?.limit),
        remaining: safeInteger(meter?.remaining),
        blocker: /^[A-Z0-9._:-]{0,120}$/.test(blocker) ? blocker : '',
      })];
    }));
  const counts = Object.freeze({
    total: meters.length,
    green: meters.filter((item) => item.trafficLight === 'GREEN').length,
    amber: meters.filter((item) => item.trafficLight === 'AMBER').length,
    red: meters.filter((item) => item.trafficLight === 'RED').length,
    grey: meters.filter((item) => item.trafficLight === 'GREY').length,
  });
  const capturedAtUtc = safeTime(parsed.capturedAtUtc);
  const finalVerdict = text(parsed.finalVerdict).toUpperCase();
  if (!capturedAtUtc
    || !['SOVEREIGN_METER_STATUS_READY', 'SOVEREIGN_METER_STATUS_AMBER_PRESENT', 'SOVEREIGN_METER_STATUS_RED_PRESENT'].includes(finalVerdict)) return null;
  return Object.freeze({
    schemaVersion: 'stephanos.sovereign-meter-status.v1',
    ok: true,
    capturedAtUtc,
    counts,
    meters,
    readOnly: true,
    arbitraryShellAllowed: false,
    secretMaterialIncluded: false,
    unknownMeansGreen: false,
    finalVerdict,
  });
}

function safeControllerLaneStatusProjection(value = {}, processId = '') {
  if (processId !== 'controller-lane-status') return null;
  const stdout = String(value?.structuredContent?.stdout || '');
  const marker = 'SOVEREIGN_COMMANDER_CONTROLLER_LANE_STATUS_RESULT=';
  const line = stdout.split(/\r?\n/).find((entry) => entry.startsWith(marker));
  if (!line) return null;
  let parsed = null;
  try { parsed = JSON.parse(line.slice(marker.length)); } catch {}
  if (!parsed
    || parsed.schemaVersion !== 'stephanos.sovereign-controller-lane-status.v1'
    || parsed.ok !== true
    || parsed.readOnly !== true
    || parsed.arbitraryShellAllowed !== false
    || parsed.sourceMutationAllowed !== false
    || parsed.mergeAuthority !== false
    || parsed.secretMaterialIncluded !== false
    || parsed.unknownMeansGreen !== false) return null;

  const bounded = (input, max = 1_000_000) => {
    if (input === null || input === undefined || input === '') return null;
    const number = Number(input);
    return Number.isSafeInteger(number) && number >= 0 && number <= max ? number : null;
  };
  const safePercent = (input) => {
    const number = Number(input);
    return Number.isFinite(number) && number >= 0 && number <= 100
      ? Math.round(number * 100) / 100
      : null;
  };
  const safeTime = (input) => {
    const candidate = text(input);
    const ms = Date.parse(candidate);
    return Number.isFinite(ms) ? new Date(ms).toISOString() : '';
  };
  const safeControllerId = (input) => {
    const candidate = text(input).slice(0, 80);
    return /^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/.test(candidate) ? candidate : '';
  };
  const safeTitle = (input) => text(input).replace(/[^A-Za-z0-9 ._()#+/&:-]/g, '').slice(0, 120);
  const safeState = (input, max = 120) => {
    const candidate = text(input).toUpperCase().slice(0, max);
    return /^[A-Z0-9._:-]{0,120}$/.test(candidate) ? candidate : '';
  };
  const safePhysicalController = (controller = {}) => {
    const controllerId = safeControllerId(controller?.controllerId);
    const trafficLight = safeState(controller?.trafficLight, 20);
    if (!controllerId || !['GREEN', 'AMBER', 'RED', 'UNKNOWN'].includes(trafficLight)) return null;
    return Object.freeze({
      controllerId,
      title: safeTitle(controller?.title),
      freshness: safeState(controller?.freshness, 40) || 'UNKNOWN',
      activityState: safeState(controller?.activityState, 80) || 'UNKNOWN',
      trafficLight,
      materialLaneCount: bounded(controller?.materialLaneCount, 100_000),
      activeLaneCount: bounded(controller?.activeLaneCount, 100_000),
      parkedLaneCount: bounded(controller?.parkedLaneCount, 100_000),
      safeEligibleWorkRemaining: bounded(controller?.safeEligibleWorkRemaining, 1_000_000),
      blocker: safeState(controller?.blocker, 120),
    });
  };
  const safeHost = (host = {}) => {
    const controllerId = safeControllerId(host?.controllerId);
    if (!controllerId) return null;
    return Object.freeze({
      controllerId,
      title: safeTitle(host?.title),
      logicalControllerCount: bounded(host?.logicalControllerCount, 1_000_000),
      activeCount: bounded(host?.activeCount, 1_000_000),
      trackingCount: bounded(host?.trackingCount, 1_000_000),
      parkedCount: bounded(host?.parkedCount, 1_000_000),
    });
  };

  const physicalControllers = Object.freeze((Array.isArray(parsed?.physical?.controllers) ? parsed.physical.controllers : [])
    .slice(0, 5)
    .map(safePhysicalController)
    .filter(Boolean));
  const hostLoads = Object.freeze((Array.isArray(parsed?.logical?.hostLoads) ? parsed.logical.hostLoads : [])
    .slice(0, 5)
    .map(safeHost)
    .filter(Boolean));
  const refillHealth = safeState(parsed?.lanes?.refillHealth, 20);
  const refillState = safeState(parsed?.lanes?.refillState, 120);
  if (!['GREEN', 'AMBER', 'RED', 'GREY'].includes(refillHealth)) return null;
  const finalVerdict = safeState(parsed.finalVerdict, 120);
  if (![
    'SOVEREIGN_CONTROLLER_LANE_STATUS_READY',
    'SOVEREIGN_CONTROLLER_LANE_STATUS_REFILL_OR_EVIDENCE_REQUIRED',
    'SOVEREIGN_CONTROLLER_LANE_STATUS_ATTENTION_REQUIRED',
    'SOVEREIGN_CONTROLLER_LANE_STATUS_UNKNOWN',
  ].includes(finalVerdict)) return null;
  const capturedAtUtc = safeTime(parsed.capturedAtUtc);
  if (!capturedAtUtc) return null;

  return Object.freeze({
    schemaVersion: 'stephanos.sovereign-controller-lane-status.v1',
    ok: true,
    capturedAtUtc,
    physical: Object.freeze({
      expected: bounded(parsed?.physical?.expected, 100),
      building: bounded(parsed?.physical?.building, 100),
      amber: bounded(parsed?.physical?.amber, 100),
      red: bounded(parsed?.physical?.red, 100),
      unknown: bounded(parsed?.physical?.unknown, 100),
      allCurrent: parsed?.physical?.allCurrent === true,
      allObservedEnabled: parsed?.physical?.allObservedEnabled === true,
      finalVerdict: safeState(parsed?.physical?.finalVerdict, 120) || 'UNKNOWN',
      controllers: physicalControllers,
    }),
    logical: Object.freeze({
      current: parsed?.logical?.current === true,
      valid: parsed?.logical?.valid === true,
      observedAtUtc: safeTime(parsed?.logical?.observedAtUtc),
      physicalControllerCount: bounded(parsed?.logical?.physicalControllerCount, 100),
      total: bounded(parsed?.logical?.total, 1_000_000),
      active: bounded(parsed?.logical?.active, 1_000_000),
      tracking: bounded(parsed?.logical?.tracking, 1_000_000),
      parked: bounded(parsed?.logical?.parked, 1_000_000),
      retired: bounded(parsed?.logical?.retired, 1_000_000),
      selectedForAdmission: bounded(parsed?.logical?.selectedForAdmission, 1_000_000),
      finalVerdict: safeState(parsed?.logical?.finalVerdict, 120) || 'UNKNOWN',
      hostLoads,
    }),
    lanes: Object.freeze({
      targetMaterialLanes: bounded(parsed?.lanes?.targetMaterialLanes, 100_000),
      activeMaterialLaneCount: bounded(parsed?.lanes?.activeMaterialLaneCount, 100_000),
      activeLaneClaimCount: bounded(parsed?.lanes?.activeLaneClaimCount, 100_000),
      reportedMaterialLaneCountSum: bounded(parsed?.lanes?.reportedMaterialLaneCountSum, 100_000),
      occupancyPercent: safePercent(parsed?.lanes?.occupancyPercent),
      freeTargetLaneSlots: bounded(parsed?.lanes?.freeTargetLaneSlots, 100_000),
      runnableBacklogCount: bounded(parsed?.lanes?.runnableBacklogCount, 1_000_000),
      parkedPhysicalLaneCount: bounded(parsed?.lanes?.parkedPhysicalLaneCount, 100_000),
      reportedSafeEligibleWorkMax: bounded(parsed?.lanes?.reportedSafeEligibleWorkMax, 1_000_000),
      reportedSafeEligibleWorkSum: bounded(parsed?.lanes?.reportedSafeEligibleWorkSum, 1_000_000),
      refillHealth,
      refillState,
    }),
    readOnly: true,
    arbitraryShellAllowed: false,
    sourceMutationAllowed: false,
    mergeAuthority: false,
    secretMaterialIncluded: false,
    unknownMeansGreen: false,
    finalVerdict,
  });
}


const CPU_SNAPSHOT_PROCESS_NAMES = new Set(['powershell','pwsh','node','msmpeng','ollama','llama-server']);
const CPU_SNAPSHOT_SCRIPT_NAMES = new Set([
  'run-vr-resource-governor.ps1',
  'run-battle-bridge-recovery-lifeboat-active-v1.ps1',
  'run-battle-bridge-recovery-lifeboat-bank-v1.ps1',
  'battle-bridge-lifeboat-fixed-control-plane-actions-v1.ps1',
  'Launch-Stephanos-Local.ps1',
  'Invoke-Stephanos-Ignite-With-Approval.ps1',
  'start-mission-orchestrator-worker.ps1',
  'stephanos-core-daemon.mjs',
  'mission-orchestrator-worker-supervised.mjs',
  'sovereign-commander-mcp.mjs',
  'serve-stephanos-dist.mjs',
  'battle-bridge-sovereign-relay-daemon.mjs',
].map((name) => name.toLowerCase()));

const UI_HEALTH_SNAPSHOT_SCHEMA = 'stephanos.ui-health-snapshot.v1';
const UI_HEALTH_OUTCOMES = new Set(['OBSERVED', 'NONCANONICAL', 'MALFORMED', 'BODY_LIMIT_EXCEEDED', 'TIMEOUT', 'NETWORK_ERROR', 'REDIRECT_REFUSED', 'UNEXPECTED_PROTOCOL']);
const UI_HEALTH_FRESHNESS = new Set(['CURRENT', 'STALE', 'UNKNOWN']);
const UI_HEALTH_BLOCKERS = new Set(['NONE', 'SERVED_SOURCE_HEAD_UNPROVEN', 'SERVED_BUILD_IDENTITY_UNPROVEN', 'SERVED_BUILD_SOURCE_MISMATCH', 'UNRECOGNIZED']);
const UI_HEALTH_BODY_BOOLEAN_FIELDS = Object.freeze([
  'canonicalService', 'canonicalRoot', 'canonicalMount', 'canonicalIdentity',
  'reportedOk', 'reportedRuntimeBuildCurrent', 'distEntryExists', 'distMetadataExists',
  'gitCommitPresent', 'runtimeMarkerPresent', 'buildTimestampPresent', 'sourceFingerprintPresent',
]);
const UI_HEALTH_DENIED_FLAGS = Object.freeze([
  'runtimeMutationAllowed', 'arbitraryTargetAllowed', 'privateBodyReturned',
  'rawPathsReturned', 'secretMaterialIncluded', 'runtimeCustodyProven', 'readinessProven',
  'unknownMeansGreen',
]);
const uiHealthOwnData = (value) => {
  try {
    if (!value || typeof value !== 'object' || uiHealthTypes.isProxy(value) || Array.isArray(value)) return null;
    const properties = Object.getOwnPropertyDescriptors(value);
    if (Object.values(properties).some((entry) => !Object.hasOwn(entry, 'value'))) return null;
    return Object.fromEntries(Object.entries(properties).map(([key, entry]) => [key, entry.value]));
  } catch { return null; }
};
const uiHealthHttpStatus = (value) => Number.isInteger(value) && value >= 100 && value <= 599;
const uiHealthBoolOrNull = (value) => value === null || typeof value === 'boolean';
const uiHealthIdentity = (values) => values.every((value) => value === true)
  ? true : values.some((value) => value === false) ? false : null;
export function projectUiHealthSnapshotV1(value) {
  const input = uiHealthOwnData(value);
  if (!input || input.schemaVersion !== UI_HEALTH_SNAPSHOT_SCHEMA
    || input.readOnly !== true || input.finalVerdict !== 'UI_HEALTH_OBSERVATION_COMPLETE'
    || UI_HEALTH_DENIED_FLAGS.some((name) => input[name] !== false)
    || typeof input.capturedAtUtc !== 'string' || input.capturedAtUtc.length !== 24
    || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(input.capturedAtUtc)
    || !Number.isFinite(Date.parse(input.capturedAtUtc))
    || new Date(input.capturedAtUtc).toISOString() !== input.capturedAtUtc
    || !UI_HEALTH_OUTCOMES.has(input.healthOutcome) || !UI_HEALTH_OUTCOMES.has(input.distOutcome)
    || (input.healthHttpStatus !== null && !uiHealthHttpStatus(input.healthHttpStatus))
    || (input.distHttpStatus !== null && !uiHealthHttpStatus(input.distHttpStatus))
    || UI_HEALTH_BODY_BOOLEAN_FIELDS.some((name) => !uiHealthBoolOrNull(input[name]))
    || (input.buildFreshness !== null && !UI_HEALTH_FRESHNESS.has(input.buildFreshness))
    || (input.blocker !== null && !UI_HEALTH_BLOCKERS.has(input.blocker))) return null;
  if ((input.healthOutcome === 'REDIRECT_REFUSED' && !(input.healthHttpStatus >= 300 && input.healthHttpStatus <= 399))
    || (input.distOutcome === 'REDIRECT_REFUSED' && !(input.distHttpStatus >= 300 && input.distHttpStatus <= 399))
    || (['OBSERVED', 'NONCANONICAL', 'MALFORMED', 'BODY_LIMIT_EXCEEDED'].includes(input.healthOutcome)
      && (input.healthHttpStatus === null || (input.healthHttpStatus >= 300 && input.healthHttpStatus <= 399)))
    || (input.distOutcome === 'OBSERVED' && input.distHttpStatus >= 300 && input.distHttpStatus <= 399)
    || input.canonicalIdentity !== uiHealthIdentity([input.canonicalService, input.canonicalRoot, input.canonicalMount])
    || (input.healthOutcome === 'OBSERVED' && (input.canonicalIdentity !== true || input.healthHttpStatus === null))
    || (input.healthOutcome === 'NONCANONICAL' && (input.canonicalIdentity === true || input.healthHttpStatus === null))
    || (!['OBSERVED', 'NONCANONICAL'].includes(input.healthOutcome)
      && (UI_HEALTH_BODY_BOOLEAN_FIELDS.some((name) => input[name] !== null) || input.buildFreshness !== null || input.blocker !== null))
    || (input.distOutcome === 'OBSERVED' && input.distHttpStatus === null)
    || ['NONCANONICAL', 'MALFORMED', 'BODY_LIMIT_EXCEEDED'].includes(input.distOutcome)) return null;
  return Object.freeze({
    schemaVersion: UI_HEALTH_SNAPSHOT_SCHEMA, capturedAtUtc: input.capturedAtUtc,
    healthHttpStatus: input.healthHttpStatus, healthOutcome: input.healthOutcome,
    ...Object.fromEntries(UI_HEALTH_BODY_BOOLEAN_FIELDS.map((name) => [name, input[name]])),
    buildFreshness: input.buildFreshness, blocker: input.blocker,
    distHttpStatus: input.distHttpStatus, distOutcome: input.distOutcome,
    readOnly: true, ...Object.fromEntries(UI_HEALTH_DENIED_FLAGS.map((name) => [name, false])),
    finalVerdict: 'UI_HEALTH_OBSERVATION_COMPLETE',
  });
}

export function safeUiHealthSnapshotProjection(value = {}, processId = '') {
  if (processId !== UI_HEALTH_SNAPSHOT_ACTION) return null;
  const stdout = value?.structuredContent?.stdout;
  if (typeof stdout !== 'string' || Buffer.byteLength(stdout, 'utf8') > 8 * 1024) return null;
  try { return projectUiHealthSnapshotV1(JSON.parse(stdout)); } catch { return null; }
}

export function safeCpuPressureSnapshotProjection(value = {}, processId = '') {
  if (processId !== 'cpu-pressure-snapshot') return null;
  const stdout = String(value?.structuredContent?.stdout || '').trim();
  if (!stdout || stdout.length > 16_000) return null;
  let parsed;
  try { parsed = JSON.parse(stdout); } catch { return null; }
  if (!parsed
    || parsed.schemaVersion !== 'stephanos.battle-bridge-cpu-pressure.v1'
    || parsed.readOnly !== true
    || parsed.sourceMutationAllowed !== false
    || parsed.processTerminationAllowed !== false
    || parsed.arbitraryShellAllowed !== false
    || parsed.arbitraryProcessInspectionAllowed !== false
    || parsed.rawCommandLinesReturned !== false
    || parsed.rawPathsReturned !== false
    || parsed.secretMaterialIncluded !== false
    || parsed.unknownMeansGreen !== false
    || parsed.finalVerdict !== 'BATTLE_BRIDGE_CPU_PRESSURE_SAMPLED') return null;
  // Do not coerce missing, string or boolean native process evidence into numbers.
  const sampleSeconds = parsed.sampleSeconds;
  const processorCount = parsed.processorCount;
  const capturedAt = text(parsed.capturedAtUtc);
  if (!Number.isFinite(Date.parse(capturedAt))
    || !Number.isFinite(sampleSeconds) || sampleSeconds < 4 || sampleSeconds > 20
    || !Number.isSafeInteger(processorCount) || processorCount < 1 || processorCount > 256
    || !Array.isArray(parsed.rows) || parsed.rows.length > 20) return null;
  const safeRows = [];
  for (const row of parsed.rows) {
    const pid = row?.pid;
    const parentPid = row?.parentPid;
    const processName = text(row?.processName);
    const startedAtUtc = text(row?.startedAtUtc);
    const script = text(row?.script);
    const cpuPercent = row?.cpuPercent;
    if (!Number.isSafeInteger(pid) || pid < 1 || pid > 2_147_483_647
      || !Number.isSafeInteger(parentPid) || parentPid < 0 || parentPid > 2_147_483_647
      || !CPU_SNAPSHOT_PROCESS_NAMES.has(processName.toLowerCase())
      || (startedAtUtc && !Number.isFinite(Date.parse(startedAtUtc)))
      || (script && !CPU_SNAPSHOT_SCRIPT_NAMES.has(script.toLowerCase()))
      || (cpuPercent !== null && (typeof cpuPercent !== 'number' || !Number.isFinite(cpuPercent) || cpuPercent < 0 || cpuPercent > 100))
      || typeof row?.sampleMatched !== 'boolean') return null;
    safeRows.push(Object.freeze({
      pid,
      processName,
      parentPid,
      startedAtUtc: startedAtUtc ? new Date(startedAtUtc).toISOString() : '',
      script,
      cpuPercent,
      sampleMatched: row.sampleMatched === true && cpuPercent !== null,
    }));
  }
  return Object.freeze({
    schemaVersion: 'stephanos.battle-bridge-cpu-pressure.v1',
    capturedAtUtc: new Date(capturedAt).toISOString(),
    sampleSeconds,
    processorCount,
    metadataAvailable: parsed.metadataAvailable === true,
    rows: Object.freeze(safeRows),
    readOnly: true,
    processTerminationAllowed: false,
    arbitraryShellAllowed: false,
    arbitraryProcessInspectionAllowed: false,
    sourceMutationAllowed: false,
    rawCommandLinesReturned: false,
    rawPathsReturned: false,
    secretMaterialIncluded: false,
    unknownMeansGreen: false,
    finalVerdict: 'BATTLE_BRIDGE_CPU_PRESSURE_SAMPLED',
  });
}

function safeVisibilitySnapshotProjection(value = {}, processId = '') {
  if (processId !== 'visibility-snapshot') return null;
  const stdout = String(value?.structuredContent?.stdout || '');
  const marker = 'SOVEREIGN_COMMANDER_VISIBILITY_SNAPSHOT_RESULT=';
  const line = stdout.split(/\r?\n/).find((entry) => entry.startsWith(marker));
  if (!line) return null;
  let parsed = null;
  try { parsed = JSON.parse(line.slice(marker.length)); } catch {}
  if (!parsed
    || parsed.schemaVersion !== 'stephanos.sovereign-visibility-snapshot.v1'
    || parsed.ok !== true
    || parsed.readOnly !== true
    || parsed.sourceMutationAllowed !== false
    || parsed.arbitraryShellAllowed !== false
    || parsed.arbitraryProcessInspectionAllowed !== false
    || parsed.rawLogsReturned !== false
    || parsed.rawPathsReturned !== false
    || parsed.secretMaterialIncluded !== false
    || parsed.mergeAuthority !== false
    || parsed.pcRestartAuthority !== false
    || parsed.remoteCommanderRequired !== false
    || parsed.unknownMeansGreen !== false) return null;

  const safeTime = (input) => {
    const candidate = text(input);
    const ms = Date.parse(candidate);
    return Number.isFinite(ms) ? new Date(ms).toISOString() : '';
  };
  const bounded = (input, max = 1_000_000) => (
    typeof input === 'number' && Number.isSafeInteger(input)
      && input >= 0 && input <= max ? input : null
  );
  const safeState = (input, max = 160) => {
    const candidate = text(input).toUpperCase().slice(0, max);
    return /^[A-Z0-9._:-]{0,160}$/.test(candidate) ? candidate : '';
  };
  const safeBranch = (input) => {
    const candidate = text(input).slice(0, 120);
    return /^[A-Za-z0-9][A-Za-z0-9._/-]{0,119}$/.test(candidate) ? candidate : '';
  };
  const repositoryHead = text(parsed?.repository?.head).toLowerCase();
  const remoteMainHead = text(parsed?.repository?.remoteMainHead).toLowerCase();
  const repository = Object.freeze({
    available: parsed?.repository?.available === true,
    head: SHA_PATTERN.test(repositoryHead) ? repositoryHead : '',
    branch: safeBranch(parsed?.repository?.branch),
    dirty: parsed?.repository?.dirty === true,
    changedEntryCount: bounded(parsed?.repository?.changedEntryCount, 100_000),
    trackedChangeCount: bounded(parsed?.repository?.trackedChangeCount, 100_000),
    untrackedCount: bounded(parsed?.repository?.untrackedCount, 100_000),
    remoteMainAvailable: parsed?.repository?.remoteMainAvailable === true && SHA_PATTERN.test(remoteMainHead),
    remoteMainHead: SHA_PATTERN.test(remoteMainHead) ? remoteMainHead : '',
    rawPathsReturned: false,
  });

  const rawHeadSync = parsed?.headSync && typeof parsed.headSync === 'object' && !Array.isArray(parsed.headSync)
    ? parsed.headSync
    : {};
  const canonicalMainHead = text(rawHeadSync.canonicalMainHead || repository.remoteMainHead).toLowerCase();
  const headSyncRepositoryHead = text(rawHeadSync.repositoryHead || repository.head).toLowerCase();
  const headSyncRuntimeHead = text(rawHeadSync.runtimeHead || parsed?.core?.sourceHead).toLowerCase();
  const syncState = safeState(rawHeadSync.syncState || 'REMOTE_MAIN_UNKNOWN', 40);
  const headSyncTrafficLight = safeState(rawHeadSync.trafficLight || 'AMBER', 20);
  const exactNextAction = safeState(rawHeadSync.exactNextAction || 'REFRESH_REMOTE_MAIN_PROOF', 80);
  const admittedSyncStates = new Set([
    'CURRENT',
    'REMOTE_MAIN_UNKNOWN',
    'REPOSITORY_HEAD_UNKNOWN',
    'REPOSITORY_DRIFT',
    'RUNTIME_HEAD_UNKNOWN',
    'RUNTIME_DRIFT',
  ]);
  const admittedHeadActions = new Set([
    'NONE',
    'REFRESH_REMOTE_MAIN_PROOF',
    'REPAIR_REPOSITORY_VISIBILITY',
    'SYNC_REPOSITORY_TO_MAIN',
    'REPAIR_RUNTIME_HEAD_VISIBILITY',
    'RELOAD_RUNTIME_AT_REPOSITORY_HEAD',
  ]);
  const safeCanonicalMainHead = SHA_PATTERN.test(canonicalMainHead) ? canonicalMainHead : '';
  const safeHeadSyncRepositoryHead = SHA_PATTERN.test(headSyncRepositoryHead) ? headSyncRepositoryHead : '';
  const safeHeadSyncRuntimeHead = SHA_PATTERN.test(headSyncRuntimeHead) ? headSyncRuntimeHead : '';
  const projectedSyncState = admittedSyncStates.has(syncState) ? syncState : 'REMOTE_MAIN_UNKNOWN';
  const projectedHeadLight = ['GREEN', 'AMBER', 'RED'].includes(headSyncTrafficLight)
    ? headSyncTrafficLight
    : 'AMBER';
  const projectedHeadAction = admittedHeadActions.has(exactNextAction)
    ? exactNextAction
    : 'REFRESH_REMOTE_MAIN_PROOF';
  const headSync = Object.freeze({
    schemaVersion: 'stephanos.sovereign-head-sync.v1',
    canonicalMainHead: safeCanonicalMainHead,
    repositoryHead: safeHeadSyncRepositoryHead,
    runtimeHead: safeHeadSyncRuntimeHead,
    remoteMainAvailable: rawHeadSync.remoteMainAvailable === true && Boolean(safeCanonicalMainHead),
    repositoryMatchesMain: rawHeadSync.repositoryMatchesMain === true
      && Boolean(safeCanonicalMainHead)
      && safeHeadSyncRepositoryHead === safeCanonicalMainHead,
    runtimeMatchesRepository: rawHeadSync.runtimeMatchesRepository === true
      && Boolean(safeHeadSyncRuntimeHead)
      && safeHeadSyncRuntimeHead === safeHeadSyncRepositoryHead,
    runtimeMatchesMain: rawHeadSync.runtimeMatchesMain === true
      && Boolean(safeCanonicalMainHead)
      && safeHeadSyncRuntimeHead === safeCanonicalMainHead,
    exactHeadChainProven: rawHeadSync.exactHeadChainProven === true
      && projectedSyncState === 'CURRENT'
      && Boolean(safeCanonicalMainHead)
      && safeHeadSyncRepositoryHead === safeCanonicalMainHead
      && safeHeadSyncRuntimeHead === safeCanonicalMainHead,
    mainChangedSinceRepository: rawHeadSync.mainChangedSinceRepository === true,
    mainChangedSinceRuntime: rawHeadSync.mainChangedSinceRuntime === true,
    syncState: projectedSyncState,
    trafficLight: projectedHeadLight,
    exactNextAction: projectedHeadAction,
    readOnly: true,
    sourceMutationAllowed: false,
    unknownMeansGreen: false,
    finalVerdict: `SOVEREIGN_HEAD_SYNC_${projectedSyncState}`,
  });

  const observationEnvelope = {
    structuredContent: { stdout: JSON.stringify(parsed?.observation || {}) },
  };
  const observation = safeBattleBridgeObservationProjection(observationEnvelope, 'battle-bridge-observe');

  const controllerEnvelope = {
    structuredContent: {
      stdout: `SOVEREIGN_COMMANDER_CONTROLLER_LANE_STATUS_RESULT=${JSON.stringify(parsed?.controllers || {})}`,
    },
  };
  const controllers = safeControllerLaneStatusProjection(controllerEnvelope, 'controller-lane-status');

  let meters = null;
  if (parsed?.meters
    && parsed.meters.schemaVersion === 'stephanos.sovereign-meter-status.v1'
    && parsed.meters.ok === true
    && parsed.meters.readOnly === true
    && parsed.meters.arbitraryShellAllowed === false
    && parsed.meters.secretMaterialIncluded === false
    && parsed.meters.unknownMeansGreen === false) {
    const meterId = (input) => {
      const candidate = text(input).toLowerCase().slice(0, 120);
      return /^[a-z0-9][a-z0-9._:-]{0,119}$/.test(candidate) ? candidate : '';
    };
    const attentionMeters = Object.freeze((Array.isArray(parsed.meters.attentionMeters)
      ? parsed.meters.attentionMeters
      : [])
      .slice(0, 12)
      .flatMap((meter) => {
        const id = meterId(meter?.meterId);
        const provider = meterId(meter?.provider);
        const source = meterId(meter?.source);
        const observationState = safeState(meter?.observationState, 40);
        const trafficLight = safeState(meter?.trafficLight, 20);
        if (!id || !provider || !source
          || !['CURRENT', 'STALE', 'UNKNOWN'].includes(observationState)
          || !['GREEN', 'AMBER', 'RED', 'GREY'].includes(trafficLight)) return [];
        return [Object.freeze({
          meterId: id,
          provider,
          source,
          observationState,
          trafficLight,
          blocker: safeState(meter?.blocker, 120),
        })];
      }));
    const finalVerdict = safeState(parsed.meters.finalVerdict, 120);
    const capturedAtUtc = safeTime(parsed.meters.capturedAtUtc);
    const counts = Object.freeze({
      total: bounded(parsed?.meters?.counts?.total, 10_000),
      green: bounded(parsed?.meters?.counts?.green, 10_000),
      amber: bounded(parsed?.meters?.counts?.amber, 10_000),
      red: bounded(parsed?.meters?.counts?.red, 10_000),
      grey: bounded(parsed?.meters?.counts?.grey, 10_000),
    });
    if (capturedAtUtc
      && Object.values(counts).every((value) => value !== null)
      && ['SOVEREIGN_METER_STATUS_READY', 'SOVEREIGN_METER_STATUS_AMBER_PRESENT', 'SOVEREIGN_METER_STATUS_RED_PRESENT'].includes(finalVerdict)) {
      meters = Object.freeze({
        schemaVersion: 'stephanos.sovereign-meter-status.v1',
        ok: true,
        capturedAtUtc,
        counts,
        attentionMeters,
        attentionMetersTruncated: parsed.meters.attentionMetersTruncated === true,
        readOnly: true,
        arbitraryShellAllowed: false,
        secretMaterialIncluded: false,
        unknownMeansGreen: false,
        finalVerdict,
      });
    }
  }

  let core = Object.freeze({ available: false });
  if (parsed?.core?.available !== false) {
    const coreEnvelope = { structuredContent: { stdout: JSON.stringify(parsed?.core || {}) } };
    core = safeCoreDaemonStatusProjection(coreEnvelope);
  }

  const proofHashes = Object.freeze((Array.isArray(parsed?.selfHeal?.dependencySelfHealProofHashes)
    ? parsed.selfHeal.dependencySelfHealProofHashes
    : [])
    .map((item) => text(item).toLowerCase())
    .filter((item) => PROOF_HASH_PATTERN.test(item))
    .slice(0, 8));
  const octopusProofHash = text(parsed?.selfHeal?.octopusSelfHealLastProofHash).toLowerCase();
  const selfHeal = Object.freeze({
    available: parsed?.selfHeal?.available === true,
    dependencySelfHealEnabled: parsed?.selfHeal?.dependencySelfHealEnabled === true,
    dependencySelfHealLastAttemptAtUtc: safeTime(parsed?.selfHeal?.dependencySelfHealLastAttemptAtUtc),
    dependencySelfHealAttemptCount: bounded(parsed?.selfHeal?.dependencySelfHealAttemptCount),
    dependencySelfHealLastVerdict: safeState(parsed?.selfHeal?.dependencySelfHealLastVerdict),
    dependencySelfHealLastBlocker: safeState(parsed?.selfHeal?.dependencySelfHealLastBlocker),
    dependencySelfHealProofHashes: proofHashes,
    octopusSelfHealEnabled: parsed?.selfHeal?.octopusSelfHealEnabled === true,
    octopusSelfHealLastAttemptAtUtc: safeTime(parsed?.selfHeal?.octopusSelfHealLastAttemptAtUtc),
    octopusSelfHealAttemptCount: bounded(parsed?.selfHeal?.octopusSelfHealAttemptCount),
    octopusSelfHealLastVerdict: safeState(parsed?.selfHeal?.octopusSelfHealLastVerdict),
    octopusSelfHealLastBlocker: safeState(parsed?.selfHeal?.octopusSelfHealLastBlocker),
    octopusSelfHealLastProofHash: PROOF_HASH_PATTERN.test(octopusProofHash) ? octopusProofHash : '',
    flywheelCycleRunning: parsed?.selfHeal?.flywheelCycleRunning === true,
    flywheelLastCycleFinishedAtUtc: safeTime(parsed?.selfHeal?.flywheelLastCycleFinishedAtUtc),
    flywheelLastStatus: safeState(parsed?.selfHeal?.flywheelLastStatus, 120),
    flywheelLastAction: safeState(parsed?.selfHeal?.flywheelLastAction, 120),
    flywheelLastBlockerCount: bounded(parsed?.selfHeal?.flywheelLastBlockerCount),
  });

  const relay = Object.freeze({
    available: parsed?.relay?.available === true,
    daemonHealthy: parsed?.relay?.daemonHealthy === true,
    carrierHealthy: parsed?.relay?.carrierHealthy === true,
    deliveryState: safeState(parsed?.relay?.deliveryState, 80),
    adaptivePollMode: safeState(parsed?.relay?.adaptivePollMode, 40),
    nextPollMs: bounded(parsed?.relay?.nextPollMs, 60_000),
    heartbeatAtUtc: safeTime(parsed?.relay?.heartbeatAtUtc),
    heartbeatAgeSeconds: bounded(parsed?.relay?.heartbeatAgeSeconds, 31_536_000),
    carrierConsecutiveFailures: bounded(parsed?.relay?.carrierConsecutiveFailures),
    scheduledMailboxFallbackExpected: parsed?.relay?.scheduledMailboxFallbackExpected === true,
    fallbackCovered: parsed?.relay?.fallbackCovered === true,
    retryIdentityPreserved: parsed?.relay?.retryIdentityPreserved === true,
    blocker: safeState(parsed?.relay?.blocker),
    finalVerdict: safeState(parsed?.relay?.finalVerdict, 120),
  });

  const safeLight = (input) => {
    const candidate = safeState(input, 20);
    return ['GREEN', 'AMBER', 'RED', 'GREY'].includes(candidate) ? candidate : 'GREY';
  };
  const maintenanceCustody = projectMaintenanceCustodyVisibilityV1(parsed.maintenanceCustody);
  const maintenanceLight = maintenanceCustodyVisibilityLightV1(maintenanceCustody);
  const health = Object.freeze({
    repository: safeLight(parsed?.health?.repository),
    core: safeLight(parsed?.health?.core),
    headSync: safeLight(parsed?.health?.headSync || headSync.trafficLight),
    services: safeLight(parsed?.health?.services),
    laneRefill: safeLight(parsed?.health?.laneRefill),
    transport: safeLight(parsed?.health?.transport),
    maintenanceCustody: maintenanceLight,
  });
  const capturedAtUtc = safeTime(parsed.capturedAtUtc);
  const finalVerdict = safeState(parsed.finalVerdict, 120);
  if (!capturedAtUtc
    || !observation
    || !controllers
    || !meters
    || ![
      'SOVEREIGN_VISIBILITY_SNAPSHOT_READY',
      'SOVEREIGN_VISIBILITY_SNAPSHOT_DEGRADED_OR_INCOMPLETE',
      'SOVEREIGN_VISIBILITY_SNAPSHOT_ATTENTION_REQUIRED',
    ].includes(finalVerdict)) return null;

  return Object.freeze({
    schemaVersion: 'stephanos.sovereign-visibility-snapshot.v1',
    ok: true,
    capturedAtUtc,
    repository,
    observation,
    core,
    headSync,
    selfHeal,
    maintenanceCustody,
    controllers,
    meters,
    relay,
    health,
    readOnly: true,
    sourceMutationAllowed: false,
    arbitraryShellAllowed: false,
    arbitraryProcessInspectionAllowed: false,
    rawLogsReturned: false,
    rawPathsReturned: false,
    secretMaterialIncluded: false,
    mergeAuthority: false,
    pcRestartAuthority: false,
    remoteCommanderRequired: false,
    unknownMeansGreen: false,
    finalVerdict: maintenanceLight === 'RED' ? 'SOVEREIGN_VISIBILITY_SNAPSHOT_ATTENTION_REQUIRED'
      : maintenanceLight === 'AMBER' && finalVerdict === 'SOVEREIGN_VISIBILITY_SNAPSHOT_READY'
        ? 'SOVEREIGN_VISIBILITY_SNAPSHOT_DEGRADED_OR_INCOMPLETE' : finalVerdict,
  });
}

function safeCapabilityParityProjection(value = {}, processId = '') {
  if (processId !== 'reconcile-remote-commander-parity') return null;
  const prefix = 'SOVEREIGN_COMMANDER_CAPABILITY_PARITY_RESULT=';
  const line = String(value?.structuredContent?.stdout || '').split(/\r?\n/).find(entry => entry.startsWith(prefix));
  if (!line) return null;
  let parsed;
  try { parsed = JSON.parse(line.slice(prefix.length)); } catch { return null; }
  return parsed?.ok === true ? projectSovereignCapabilityCatalogTruth(parsed) : null;
}

function safeStarfieldVrTelemetryArchiveProjection(value = {}, processId = '') {
  if (processId !== 'starfield-vr-telemetry-archive') return null;
  // The network completion envelope may contain an inner maintenance
  // execution envelope. The generic projector unwraps it, so archive parsing
  // must use that same trusted execution frame rather than the outer wrapper.
  const executionEnvelope = findMaintenanceExecutionEnvelope(value);
  const source = Object.keys(executionEnvelope).length > 0 ? executionEnvelope : value;
  const stdout = String(source?.structuredContent?.stdout || '');
  const marker = 'STARFIELD_VR_TELEMETRY_ARCHIVE_RESULT=';
  const line = stdout.split(/\r?\n/).find((entry) => entry.startsWith(marker));
  if (!line) return null;
  let parsed = null;
  try { parsed = JSON.parse(line.slice(marker.length)); } catch {}
  if (!parsed || parsed.schemaVersion !== 'stephanos.starfield-vr-telemetry-archive.v1'
    || parsed.ok !== true
    || parsed.readOnly !== true || parsed.sourceMutationAllowed !== false
    || parsed.arbitraryShellAllowed !== false || parsed.rawTelemetryReturned !== false
    || parsed.hostPathsReturned !== false || parsed.secretMaterialReturned !== false
    || parsed.unknownMeansGreen !== false
    || !['STARFIELD_VR_TELEMETRY_ARCHIVE_READY', 'STARFIELD_VR_TELEMETRY_ARCHIVE_NO_SESSIONS'].includes(parsed.finalVerdict)) return null;
  const count = (value, max = 1_000_000_000) => (
    Number.isSafeInteger(value) && value >= 0 && value <= max ? value : null
  );
  const metric = (value, max = 1_000_000) => (
    value === null || value === undefined ? null
      : Number.isFinite(value) && value >= 0 && value <= max ? value : null
  );
  const token = (value) => {
    const s = typeof value === 'string' ? value : '';
    return /^[A-Za-z0-9._:-]{1,120}$/.test(s) ? s : '';
  };
  const time = (value) => {
    if (typeof value !== 'string' || value.length > 60) return '';
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? new Date(ms).toISOString() : '';
  };
  const totalSessions = count(parsed.totalSessions, 1_000_000);
  const offset = count(parsed.offset, 1_000_000);
  const limit = count(parsed.limit, 12);
  const nextOffset = parsed.nextOffset === null ? null : count(parsed.nextOffset, 1_000_000);
  if (!time(parsed.generatedAtUtc) || totalSessions === null
    || offset === null || limit === null || limit < 1
    || !Array.isArray(parsed.sessions) || parsed.sessions.length > limit
    || (parsed.hasMore === true && nextOffset === null)
    || (parsed.hasMore !== true && parsed.hasMore !== false)) return null;
  const sessions = parsed.sessions.map((item) => ({
    sessionId: token(item?.sessionId),
    endedAtUtc: time(item?.endedAtUtc),
    enteredAtUtc: time(item?.enteredAtUtc),
    provider: ['mutar-openxr', 'vorpx'].includes(item?.provider) ? item.provider : 'UNKNOWN',
    sourceHead: SHA_PATTERN.test(item?.sourceHead || '') ? item.sourceHead : '',
    launchSessionId: token(item?.launchSessionId),
    configurationFingerprintSha256: PROOF_HASH_PATTERN.test(item?.configurationFingerprintSha256 || '')
      ? item.configurationFingerprintSha256 : '',
    sessionOutcome: token(item?.sessionOutcome) || 'UNKNOWN',
    sampleCount: count(item?.sampleCount),
    partialTelemetry: item?.partialTelemetry === true,
    csvPresent: item?.csvPresent === true,
    summaryPresent: item?.summaryPresent === true,
    sessionReceiptPresent: item?.sessionReceiptPresent === true,
    avgApplicationFrameTimeMs: metric(item?.avgApplicationFrameTimeMs),
    p95ApplicationFrameTimeMs: metric(item?.p95ApplicationFrameTimeMs),
    p99ApplicationFrameTimeMs: metric(item?.p99ApplicationFrameTimeMs),
    avgDeliveredCadenceHz: metric(item?.avgDeliveredCadenceHz, 1000),
    headsetRefreshRateHz: metric(item?.headsetRefreshRateHz, 1000),
    maxEyePresentationSkewMs: metric(item?.maxEyePresentationSkewMs),
    maxPoseAgeMs: metric(item?.maxPoseAgeMs),
    avgGpuUtilPct: metric(item?.avgGpuUtilPct, 100),
    avgSystemCpuPct: metric(item?.avgSystemCpuPct, 100),
    maxLlamaServerCount: count(item?.maxLlamaServerCount, 10000),
    telemetryMissingCount: count(item?.telemetryMissingCount, 1000),
    crashEvidenceCount: count(item?.crashEvidenceCount, 1000),
  }));
  if (sessions.some((s) => !s.sessionId)
    || !token(parsed.newestSessionId) && totalSessions > 0) return null;
  return Object.freeze({
    schemaVersion: 'stephanos.starfield-vr-telemetry-archive.v1',
    ok: true,
    generatedAtUtc: time(parsed.generatedAtUtc),
    directoryAvailable: parsed.directoryAvailable === true,
    totalSessions,
    newestSessionId: token(parsed.newestSessionId),
    offset, limit, nextOffset, hasMore: parsed.hasMore,
    sessions: Object.freeze(sessions),
    readOnly: true, sourceMutationAllowed: false,
    arbitraryShellAllowed: false, rawTelemetryReturned: false,
    hostPathsReturned: false, secretMaterialReturned: false,
    unknownMeansGreen: false, finalVerdict: parsed.finalVerdict,
  });
}

function safeStarfieldVrTelemetryProjection(value = {}, processId = '') {
  if (!['report-starfield-vr-telemetry', 'starfield-vr-telemetry-refresh'].includes(processId)) return null;
  const stdout = String(value?.structuredContent?.stdout || '');
  const marker = 'STARFIELD_VR_TELEMETRY_HEADLINE_RESULT=';
  const line = stdout.split(/\r?\n/).find((entry) => entry.startsWith(marker));
  if (!line) return null;
  let parsed = null;
  try { parsed = JSON.parse(line.slice(marker.length)); } catch {}
  if (!parsed
    || parsed.schemaVersion !== 'stephanos.starfield-vr-telemetry-headline.v1'
    || parsed.primaryTelemetryPublished !== true
    || parsed.rawTelemetryReturned !== false
    || parsed.hostPathsReturned !== false
    || parsed.secretMaterialReturned !== false) return null;

  const safeText = (input, max = 240) => {
    const candidate = text(input).replace(/[\r\n\t]/g, ' ').slice(0, max);
    return /^[\x20-\x7E]*$/.test(candidate) ? candidate : '';
  };
  const boundedCount = (input, max = 10_000_000) => {
    if (input === null || input === undefined || input === '') return null;
    const number = Number(input);
    return Number.isSafeInteger(number) && number >= 0 && number <= max ? number : null;
  };
  const boundedMetric = (input, min = 0, max = 1_000_000_000) => {
    if (input === null || input === undefined || input === '') return null;
    const number = Number(input);
    return Number.isFinite(number) && number >= min && number <= max
      ? Math.round(number * 100) / 100
      : null;
  };
  const safeTime = (input) => {
    const candidate = text(input);
    const ms = Date.parse(candidate);
    return Number.isFinite(ms) ? new Date(ms).toISOString() : '';
  };
  const headline = parsed?.headline && typeof parsed.headline === 'object' && !Array.isArray(parsed.headline)
    ? parsed.headline
    : {};
  const sourceHead = safeText(headline.sourceHead, 40).toLowerCase();
  const signals = Object.freeze((Array.isArray(headline.signals) ? headline.signals : [])
    .map((item) => safeText(item, 120))
    .filter((item) => /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/.test(item))
    .slice(0, 32));
  const finalVerdict = safeText(parsed.finalVerdict, 120);
  const generatedAtUtc = safeTime(parsed.generatedAtUtc);
  if (!generatedAtUtc
    || !['STARFIELD_VR_TELEMETRY_REPORT_PUBLISHED', 'STARFIELD_VR_TELEMETRY_REPORT_DEGRADED'].includes(finalVerdict)) return null;

  const publication = Object.freeze({
    packet: parsed?.publication?.packet === true,
    history: parsed?.publication?.history === true,
    loop: parsed?.publication?.loop === true,
    event: parsed?.publication?.event === true,
  });
  if (!publication.packet || !publication.history) return null;
  const degraded = finalVerdict === 'STARFIELD_VR_TELEMETRY_REPORT_DEGRADED';

  return Object.freeze({
    schemaVersion: 'stephanos.starfield-vr-telemetry-headline.v1',
    ok: parsed.ok === true,
    generatedAtUtc,
    finalVerdict,
    sessionId: safeText(parsed.sessionId, 160),
    headline: Object.freeze({
      focus: safeText(headline.focus, 120),
      provider: safeText(headline.provider, 80),
      providerIdentityStatus: safeText(headline.providerIdentityStatus, 80),
      launchSessionId: safeText(headline.launchSessionId, 160),
      sourceHead: SHA_PATTERN.test(sourceHead) ? sourceHead : '',
      telemetrySessionId: safeText(headline.telemetrySessionId, 160),
      signals,
      sessionOutcome: safeText(headline.sessionOutcome, 80),
      partialTelemetry: headline.partialTelemetry === true,
      crashEvidenceCount: boundedCount(headline.crashEvidenceCount, 10_000),
      sampleCount: boundedCount(headline.sampleCount),
      avgGpuUtilPct: boundedMetric(headline.avgGpuUtilPct, 0, 100),
      maxGpuUtilPct: boundedMetric(headline.maxGpuUtilPct, 0, 100),
      maxGpuMemoryPct: boundedMetric(headline.maxGpuMemoryPct, 0, 100),
      avgStarfieldCpuPct: boundedMetric(headline.avgStarfieldCpuPct, 0, 100),
      avgSystemCpuPct: boundedMetric(headline.avgSystemCpuPct, 0, 100),
      maxLlamaServerCount: boundedCount(headline.maxLlamaServerCount, 1000),
      airLinkRuntimeSamplePct: boundedMetric(headline.airLinkRuntimeSamplePct, 0, 100),
      minGameDriveFreeGiB: boundedMetric(headline.minGameDriveFreeGiB, 0, 10_000_000),
      minGameDriveFreePct: boundedMetric(headline.minGameDriveFreePct, 0, 100),
      avgGameDriveActivePct: boundedMetric(headline.avgGameDriveActivePct, 0, 100),
      maxGameDriveLatencyMs: boundedMetric(headline.maxGameDriveLatencyMs, 0, 10_000_000),
      maxGameDriveQueueLength: boundedMetric(headline.maxGameDriveQueueLength, 0, 1_000_000),
      maxPagesPerSec: boundedMetric(headline.maxPagesPerSec, 0, 1_000_000_000),
      storageTelemetryAvailable: headline.storageTelemetryAvailable === true,
      topRecommendation: safeText(headline.topRecommendation, 240),
      topRecommendationSource: safeText(headline.topRecommendationSource, 160),
      projectLoopState: safeText(headline.projectLoopState, 120),
      projectTelemetryGapCount: boundedCount(headline.projectTelemetryGapCount, 10_000),
      projectNextExperiment: safeText(headline.projectNextExperiment, 240),
    }),
    history: Object.freeze({
      sessionCount: boundedCount(parsed?.history?.sessionCount, 1_000_000),
      newestSessionId: safeText(parsed?.history?.newestSessionId, 160),
    }),
    publication,
    degraded,
    primaryTelemetryPublished: true,
    auxiliaryProjectionPublished: parsed.auxiliaryProjectionPublished === true,
    sharedWorkspacePublished: parsed.sharedWorkspacePublished === true,
    rawTelemetryReturned: false,
    hostPathsReturned: false,
    secretMaterialReturned: false,
  });
}

function safePreservationConvergenceProjection(value = {}, command = {}) {
  const executionEnvelope = findMaintenanceExecutionEnvelope(value);
  const source = Object.keys(executionEnvelope).length > 0 ? executionEnvelope : value;
  const processId = text(source?.command?.plan?.processId);
  const status = source?.structuredContent?.status;
  const stdout = String(source?.structuredContent?.stdout || '');
  const marker = 'SOVEREIGN_PRESERVATION_CONVERGENCE_RESULT=';
  const line = stdout.split(/\r?\n/).find((entry) => entry.startsWith(marker));
  let parsed = null;
  try { parsed = line ? JSON.parse(line.slice(marker.length)) : null; } catch {}
  const proofHash = text(parsed?.proofHash).toLowerCase();
  const proofCore = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    ? {
      schemaVersion: parsed.schemaVersion,
      timestampUtc: parsed.timestampUtc,
      canonicalOwnerGoal: parsed.canonicalOwnerGoal,
      relatedPr: parsed.relatedPr,
      branch: parsed.branch,
      oldHead: parsed.oldHead,
      protectedMainHead: parsed.protectedMainHead,
      newHead: parsed.newHead,
      changed: parsed.changed,
      pushed: parsed.pushed,
      diffCheckPassed: parsed.diffCheckPassed,
      oldHeadAncestorPreserved: parsed.oldHeadAncestorPreserved,
      mainAncestorPreserved: parsed.mainAncestorPreserved,
      exactHeadWriterGuard: parsed.exactHeadWriterGuard,
      nonForcePushOnly: parsed.nonForcePushOnly,
      mergeAuthority: parsed.mergeAuthority,
      directMainWriteAllowed: parsed.directMainWriteAllowed,
      forcePushAllowed: parsed.forcePushAllowed,
      rebaseAllowed: parsed.rebaseAllowed,
      resetAllowed: parsed.resetAllowed,
      leaseSeizureAllowed: parsed.leaseSeizureAllowed,
      finalVerdict: parsed.finalVerdict,
    }
    : null;
  const recomputedProofHash = proofCore
    ? createHash('sha256').update(JSON.stringify(proofCore)).digest('hex')
    : '';
  const oldHead = text(parsed?.oldHead).toLowerCase();
  const protectedMainHead = text(parsed?.protectedMainHead).toLowerCase();
  const newHead = text(parsed?.newHead).toLowerCase();
  const branch = text(parsed?.branch);
  const relatedPr = Number(parsed?.relatedPr);
  const valid = processId === 'preservation-converge-pr-branch'
    && Number.isInteger(status) && status === 0
    && parsed?.ok === true
    && parsed?.schemaVersion === 'stephanos.sovereign-preservation-convergence.v1'
    && parsed?.finalVerdict === 'SOVEREIGN_PRESERVATION_CONVERGENCE_COMPLETE'
    && relatedPr === Number(command?.targetPrNumber)
    && branch === text(command?.targetBranch)
    && oldHead === text(command?.targetHead).toLowerCase()
    && protectedMainHead === text(command?.expectedHead).toLowerCase()
    && SHA_PATTERN.test(newHead)
    && PROOF_HASH_PATTERN.test(proofHash)
    && proofHash === recomputedProofHash
    && parsed?.changed === (newHead !== oldHead)
    && parsed?.pushed === parsed?.changed
    && parsed?.canonicalOwnerGoal === '#2573'
    && typeof parsed?.timestampUtc === 'string'
    && Number.isFinite(Date.parse(parsed.timestampUtc))
    && parsed?.diffCheckPassed === true
    && parsed?.oldHeadAncestorPreserved === true
    && parsed?.mainAncestorPreserved === true
    && parsed?.exactHeadWriterGuard === true
    && parsed?.nonForcePushOnly === true
    && parsed?.mergeAuthority === false
    && parsed?.directMainWriteAllowed === false
    && parsed?.forcePushAllowed === false
    && parsed?.rebaseAllowed === false
    && parsed?.resetAllowed === false
    && parsed?.leaseSeizureAllowed === false;
  if (!valid) return null;
  return Object.freeze({
    schemaVersion: 'stephanos.sovereign-preservation-convergence.v1',
    ok: true,
    relatedPr,
    branch,
    oldHead,
    protectedMainHead,
    newHead,
    changed: parsed?.changed === true,
    pushed: parsed?.pushed === true,
    proofHash,
    finalVerdict: 'SOVEREIGN_PRESERVATION_CONVERGENCE_COMPLETE',
    mergeAuthority: false,
    directMainWriteAllowed: false,
    forcePushAllowed: false,
    rebaseAllowed: false,
    resetAllowed: false,
    leaseSeizureAllowed: false,
  });
}

function safeControllerActivityPublicationProjection(value = {}, processId = '') {
  if (processId !== 'publish-controller-activity') return null;
  const stdout = String(value?.structuredContent?.stdout || '');
  const marker = 'SOVEREIGN_COMMANDER_CONTROLLER_ACTIVITY_PUBLISH_RESULT=';
  const line = stdout.split(/\r?\n/).find((entry) => entry.startsWith(marker));
  if (!line) return null;
  let parsed = null;
  try { parsed = JSON.parse(line.slice(marker.length)); } catch {}
  const controllerId = text(parsed?.controllerId);
  const runId = text(parsed?.runId);
  const statusId = text(parsed?.statusId);
  const proofId = text(parsed?.proofId);
  const executionState = text(parsed?.executionState).toUpperCase();
  const materialLaneCount = parsed?.materialLaneCount;
  const materialActionsSucceeded = parsed?.materialActionsSucceeded;
  if (!parsed
    || parsed.schemaVersion !== 'stephanos.sovereign-controller-activity-publish.v1'
    || parsed.ok !== true
    || parsed.finalVerdict !== 'SOVEREIGN_CONTROLLER_ACTIVITY_PUBLISHED'
    || !CANONICAL_CONTROLLER_IDS.has(controllerId)
    || !/^[A-Za-z0-9._-]{1,80}$/.test(runId)
    || !/^controller-[A-Za-z0-9._-]+-activity$/.test(statusId)
    || !CONTROLLER_ACTIVITY_EXECUTION_STATES.has(executionState)
    || !Number.isSafeInteger(materialLaneCount) || materialLaneCount < 0 || materialLaneCount > 15
    || !Number.isSafeInteger(materialActionsSucceeded) || materialActionsSucceeded < 0 || materialActionsSucceeded > 100_000
    || parsed.arbitraryShellAllowed !== false
    || parsed.sourceMutationAllowed !== false
    || parsed.mergeAuthority !== false
    || parsed.secretMaterialIncluded !== false) return null;
  return Object.freeze({
    schemaVersion: parsed.schemaVersion,
    ok: true,
    controllerId,
    runId,
    statusWritten: parsed.statusWritten === true,
    proofWritten: parsed.proofWritten === true,
    statusId,
    proofId: /^[A-Za-z0-9._-]{0,160}$/.test(proofId) ? proofId : '',
    executionState,
    materialLaneCount,
    materialActionsSucceeded,
    finalVerdict: parsed.finalVerdict,
    arbitraryShellAllowed: false,
    sourceMutationAllowed: false,
    mergeAuthority: false,
    secretMaterialIncluded: false,
  });
}

function safeMaintenanceProjection(value = {}) {
  const executionEnvelope = findMaintenanceExecutionEnvelope(value);
  const source = Object.keys(executionEnvelope).length > 0 ? executionEnvelope : value;
  const proofHash = text(source?.proofHash).toLowerCase();
  const processId = text(source?.command?.plan?.processId);
  const status = source?.structuredContent?.status;
  const errorCode = text(source?.structuredContent?.errorCode);
  return Object.freeze({
    ok: source?.ok === true,
    finalVerdict: text(source?.finalVerdict),
    proofHash: PROOF_HASH_PATTERN.test(proofHash) ? proofHash : '',
    processId: /^[A-Za-z0-9][A-Za-z0-9._-]{1,119}$/.test(processId) ? processId : '',
    status: Number.isInteger(status) ? status : null,
    errorCode: /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/.test(errorCode) ? errorCode : '',
    runtimeProof: safeRuntimeProofProjection(source, processId),
    browserObservation: safeBrowserObservationProjection(source, processId),
    aiCommanderAcceptance: safeAiCommanderAcceptanceProjection(source, processId),
    observation: safeBattleBridgeObservationProjection(source, processId),
    meterStatus: safeMeterStatusProjection(source, processId),
    controllerLaneStatus: safeControllerLaneStatusProjection(source, processId),
    controllerActivityPublication: safeControllerActivityPublicationProjection(source, processId),
    capabilityParity: safeCapabilityParityProjection(source, processId),
    starfieldVrTelemetry: safeStarfieldVrTelemetryProjection(source, processId),
  });
}

const FLEET_MAINTENANCE_OWNER_BLOCKERS = new Set([
  SOVEREIGN_MAINTENANCE_CUSTODY_BLOCKER,
  'SOVEREIGN_MAINTENANCE_OWNER_BUSY',
  'SOVEREIGN_MAINTENANCE_OWNER_UNAVAILABLE',
]);

function safeFleetMaintenanceFailureProjection(value = {}, expectedAction = '') {
  if (expectedAction !== FLEET_SUPERVISOR_ACTION) return null;
  let source = value;
  for (let depth = 0; depth < 5; depth += 1) {
    if (!source || typeof source !== 'object' || Array.isArray(source)) return null;
    // Wrappers may nest, but another command cannot lend its child's identity.
    if (Object.hasOwn(source, 'command')) break;
    source = depth < 4 ? source.structuredContent : null;
  }
  const command = source?.command;
  if (source?.ok !== false || command?.dispatchAllowed !== true
    || command.operation !== 'MAINTENANCE_ACTION'
    || command.plan?.kind !== 'fixed-process'
    || command.plan.processId !== expectedAction) return null;
  const execution = source.structuredContent;
  let errorCode = '';
  let executionBlocker;
  if (source.finalVerdict === 'SOVEREIGN_COMMANDER_EXECUTION_BLOCKED') {
    if (!FLEET_MAINTENANCE_OWNER_BLOCKERS.has(source.blocker)) return null;
    // A pre-launch owner denial has no execution output. A post-execution
    // custody hold is distinct: it must carry the canonical negative evidence,
    // and never supplies a successful fleet terminal receipt or custody release.
    if (Object.hasOwn(source, 'structuredContent')) {
      if (source.blocker !== SOVEREIGN_MAINTENANCE_CUSTODY_BLOCKER
        || !execution || typeof execution !== 'object' || Array.isArray(execution)
        || typeof execution.ok !== 'boolean'
        || !(execution.status === null || Number.isInteger(execution.status))
        || typeof execution.signal !== 'string' || typeof execution.errorCode !== 'string'
        || execution.ok !== (execution.status === 0 && !execution.signal && !execution.errorCode)
        || typeof execution.stdout !== 'string' || typeof execution.stderr !== 'string'
        || !sovereignMaintenanceCustodyUnprovenV1(execution,
          readSovereignMaintenanceTerminalReceiptV1(execution.stdout, expectedAction), expectedAction)) return null;
      if (['ETIMEDOUT', 'ABORT_ERR'].includes(execution.errorCode)) errorCode = execution.errorCode;
    } else if (Object.hasOwn(source, 'status')) return null;
    executionBlocker = source.blocker;
  } else if (source.finalVerdict === 'SOVEREIGN_COMMANDER_EXECUTION_FAILED') {
    if (!execution || execution.ok !== false || execution.status !== null
      || !['ETIMEDOUT', 'ABORT_ERR'].includes(execution.errorCode)
      || typeof execution.stdout !== 'string' || typeof execution.stderr !== 'string') return null;
    errorCode = execution.errorCode;
    executionBlocker = SOVEREIGN_MAINTENANCE_CUSTODY_BLOCKER;
  } else return null;
  return Object.freeze({ processId: expectedAction, status: null, errorCode, executionBlocker });
}

function safeFleetSupervisorExecutionProjection(value = {}) {
  const source = findMaintenanceExecutionEnvelope(value);
  const execution = source?.structuredContent;
  if (source?.command?.plan?.processId !== FLEET_SUPERVISOR_ACTION
    || !execution || ![0, 2].includes(execution.status)
    || execution.ok !== (execution.status === 0)
    || (execution.signal !== undefined && execution.signal !== '')
    || (execution.errorCode !== undefined && execution.errorCode !== '')
    || source.ok !== (execution.status === 0)
    || source.finalVerdict !== (source.ok
      ? 'SOVEREIGN_COMMANDER_COMMAND_COMPLETED' : 'SOVEREIGN_COMMANDER_EXECUTION_FAILED')
    || (source.ok && !PROOF_HASH_PATTERN.test(text(source.proofHash)))) return null;
  const receipt = readSovereignMaintenanceTerminalReceiptV1(execution.stdout, FLEET_SUPERVISOR_ACTION);
  if (sovereignMaintenanceCustodyUnprovenV1(execution, receipt, FLEET_SUPERVISOR_ACTION)) return null;
  return projectFleetSupervisorReceiptV1(receipt, execution.status);
}

function findMaintenanceExecutionEnvelope(value = {}) {
  let candidate = value;
  for (let depth = 0; depth < 5; depth += 1) {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return {};
    const processId = text(candidate?.command?.plan?.processId);
    const status = candidate?.structuredContent?.status;
    if (processId && Number.isInteger(status)) return candidate;
    candidate = candidate.structuredContent;
  }
  return {};
}

function findFailedMaintenanceExecutionEnvelope(value = {}) {
  let candidate = value;
  for (let depth = 0; depth < 5; depth += 1) {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return {};
    const processId = text(candidate?.command?.plan?.processId);
    const rawStatus = candidate?.structuredContent?.status;
    const status = Number.isInteger(rawStatus) ? rawStatus : null;
    const errorCode = text(candidate?.structuredContent?.errorCode);
    const hasBoundedOutput = typeof candidate?.structuredContent?.stdout === 'string'
      || typeof candidate?.structuredContent?.stderr === 'string';
    const failedByExit = Number.isInteger(status) && status !== 0;
    const failedByRunner = status === null && Boolean(errorCode);
    if (
      candidate?.ok === false
      && candidate?.finalVerdict === 'SOVEREIGN_COMMANDER_EXECUTION_FAILED'
      && processId
      && (failedByExit || failedByRunner)
      && hasBoundedOutput
    ) {
      return candidate;
    }
    candidate = candidate.structuredContent;
  }
  return {};
}

function safeMaintenanceFailureProjection(value = {}, expectedAction = '') {
  const source = findFailedMaintenanceExecutionEnvelope(value);
  if (!source || Object.keys(source).length === 0) return null;
  const processId = text(source?.command?.plan?.processId);
  const rawStatus = source?.structuredContent?.status;
  const status = Number.isInteger(rawStatus) ? rawStatus : null;
  const errorCode = text(source?.structuredContent?.errorCode);
  let executionBlocker = text(source?.blocker);
  if (processId === 'publish-controller-activity') {
    const stdout = String(source?.structuredContent?.stdout || '');
    const marker = 'SOVEREIGN_COMMANDER_CONTROLLER_ACTIVITY_PUBLISH_RESULT=';
    const line = stdout.split(/\r?\n/).find((entry) => entry.startsWith(marker));
    let parsed = null;
    try { parsed = line ? JSON.parse(line.slice(marker.length)) : null; } catch {}
    const innerBlocker = text(parsed?.blocker);
    if (innerBlocker) executionBlocker = innerBlocker;
  }
  const safeToken = (candidate, max = 160) => (
    candidate.length <= max && /^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(candidate) ? candidate : ''
  );
  const safeErrorCode = safeToken(errorCode);
  const safeExecutionBlocker = safeToken(executionBlocker);
  const failedByExit = Number.isInteger(status) && status !== 0;
  const failedByRunner = status === null && Boolean(safeErrorCode || safeExecutionBlocker);
  if (
    source?.ok !== false
    || source?.finalVerdict !== 'SOVEREIGN_COMMANDER_EXECUTION_FAILED'
    || processId !== text(expectedAction)
    || (!failedByExit && !failedByRunner)
  ) return null;
  return Object.freeze({
    processId,
    status,
    errorCode: safeErrorCode,
    executionBlocker: safeExecutionBlocker,
  });
}

export function safeStarfieldVrResourcePreflightProjection(value = {}) {
  const failureEnvelope = findFailedMaintenanceExecutionEnvelope(value);
  const executionEnvelope = findMaintenanceExecutionEnvelope(value);
  const source = Object.keys(failureEnvelope).length > 0
    ? failureEnvelope
    : (Object.keys(executionEnvelope).length > 0 ? executionEnvelope : value);
  const structured = source?.structuredContent && typeof source.structuredContent === 'object'
    ? source.structuredContent
    : {};
  const rawStatus = structured?.status;
  // A missing, boolean or textual native child status is not proof of exit zero.
  const status = Number.isSafeInteger(rawStatus) ? rawStatus : null;
  const stdout = String(structured?.stdout || '').trim();
  const stderr = String(structured?.stderr || '').trim();
  let parsed = null;
  try { parsed = stdout ? JSON.parse(stdout) : null; } catch {}

  const safeModels = (items) => Object.freeze(
    (Array.isArray(items) ? items : [])
      .map((item) => text(item))
      .filter((item) => /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,119}$/.test(item))
      .slice(0, 32),
  );
  const safeDiagnostic = (value) => String(value || '')
    .replace(/[A-Za-z]:\\Users\\[^\\\r\n]+/gi, '%USERPROFILE%')
    .replace(/\b(?:gh[pousr]_[A-Za-z0-9_]+|github_pat_[A-Za-z0-9_]+)\b/g, '[redacted]')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 480);

  if (!parsed || parsed.schemaVersion !== 'stephanos.vr-resource-governor.v1') {
    if (!Number.isInteger(status) || status === 0) return null;
    const diagnostic = safeDiagnostic(stderr || stdout);
    return Object.freeze({
      ok: false,
      finalVerdict: 'STARFIELD_VR_RESOURCE_PREFLIGHT_FAILED',
      blocker: /\bThe property\b/i.test(diagnostic)
        ? 'STARFIELD_VR_RESOURCE_PREFLIGHT_STRICTMODE_PROPERTY'
        : 'STARFIELD_VR_RESOURCE_PREFLIGHT_EXECUTION_FAILED',
      status,
      phase: '',
      active: false,
      reason: '',
      profileName: '',
      profileProcessName: '',
      parkAllModels: false,
      localModelAllowed: null,
      zeroLocalModelInvariant: false,
      evictionHealthy: false,
      loadedModelsBefore: Object.freeze([]),
      loadedModelsAfter: Object.freeze([]),
      reappearanceDetected: false,
      reappearanceCount: 0,
      diagnostic,
    });
  }

  const profile = parsed.profile && typeof parsed.profile === 'object' && !Array.isArray(parsed.profile)
    ? parsed.profile
    : {};
  const phase = text(parsed.phase);
  const loadedModelsAfter = safeModels(parsed.loadedModelsAfter);
  const invariantsGreen = parsed.active === true
    && profile.parkAllModels === true
    && parsed.localModelAllowed === false
    && parsed.zeroLocalModelInvariant === true
    && parsed.evictionHealthy === true
    && loadedModelsAfter.length === 0;
  const ok = Number.isInteger(status) && status === 0 && invariantsGreen;
  return Object.freeze({
    ok,
    finalVerdict: ok
      ? 'STARFIELD_VR_RESOURCE_PREFLIGHT_PASSED'
      : 'STARFIELD_VR_RESOURCE_PREFLIGHT_FAILED',
    blocker: ok ? '' : 'STARFIELD_VR_RESOURCE_PREFLIGHT_INVARIANT_FAILED',
    status: Number.isInteger(status) ? status : null,
    phase,
    active: parsed.active === true,
    reason: /^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/.test(text(parsed.reason)) ? text(parsed.reason) : '',
    profileName: /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/.test(text(profile.name)) ? text(profile.name) : '',
    profileProcessName: /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/.test(text(profile.processName)) ? text(profile.processName) : '',
    parkAllModels: profile.parkAllModels === true,
    localModelAllowed: typeof parsed.localModelAllowed === 'boolean' ? parsed.localModelAllowed : null,
    zeroLocalModelInvariant: parsed.zeroLocalModelInvariant === true,
    evictionHealthy: parsed.evictionHealthy === true,
    loadedModelsBefore: safeModels(parsed.loadedModelsBefore),
    loadedModelsAfter,
    reappearanceDetected: parsed.reappearanceDetected === true,
    reappearanceCount: Number.isInteger(Number(parsed.reappearanceCount)) ? Number(parsed.reappearanceCount) : 0,
    diagnostic: '',
  });
}

function safeVrVirtualAirLinkAcceptanceProjection(value = {}) {
  const failureEnvelope = findFailedMaintenanceExecutionEnvelope(value);
  const executionEnvelope = findMaintenanceExecutionEnvelope(value);
  const source = Object.keys(failureEnvelope).length > 0
    ? failureEnvelope
    : (Object.keys(executionEnvelope).length > 0 ? executionEnvelope : value);
  const raw = text(source?.structuredContent?.stdout);
  let parsed = null;
  try { parsed = raw ? JSON.parse(raw) : null; } catch {}
  if (!parsed || parsed.schemaVersion !== 'stephanos.vr-virtual-airlink-acceptance.v1') return null;
  const safeModels = (items) => Object.freeze(
    (Array.isArray(items) ? items : [])
      .map((item) => text(item))
      .filter((item) => /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,119}$/.test(item))
      .slice(0, 32),
  );
  const safeGpu = (gpu) => {
    if (!gpu || typeof gpu !== 'object' || Array.isArray(gpu)) return null;
    const integerOrNull = (value) => Number.isInteger(Number(value)) ? Number(value) : null;
    return Object.freeze({
      available: gpu.available === true,
      memoryUsedMiB: integerOrNull(gpu.memoryUsedMiB),
      memoryTotalMiB: integerOrNull(gpu.memoryTotalMiB),
      utilizationGpuPercent: integerOrNull(gpu.utilizationGpuPercent),
    });
  };
  const blocker = text(parsed.blocker);
  const finalVerdict = text(parsed.finalVerdict);
  if (!['SOVEREIGN_COMMANDER_VIRTUAL_AIR_LINK_ACCEPTANCE_PASSED', 'SOVEREIGN_COMMANDER_VIRTUAL_AIR_LINK_ACCEPTANCE_FAILED'].includes(finalVerdict)) return null;
  if (blocker && !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/.test(blocker)) return null;
  return Object.freeze({
    ok: parsed.ok === true,
    finalVerdict,
    blocker,
    virtualAirLinkTestUsed: parsed.virtualAirLinkTestUsed === true,
    virtualAirLinkRestoredOff: parsed.virtualAirLinkRestoredOff === true,
    launchAllowed: parsed.launchAllowed === true,
    realHeadsetProofClaimed: parsed.realHeadsetProofClaimed === true,
    governorWatchStarted: parsed.governorWatchStarted === true,
    governorWatchProcessCount: Number.isInteger(Number(parsed.governorWatchProcessCount)) ? Number(parsed.governorWatchProcessCount) : 0,
    lightweightModel: text(parsed.lightweightModel),
    loadedModelsBefore: safeModels(parsed.loadedModelsBefore),
    heavyModelsBefore: safeModels(parsed.heavyModelsBefore),
    heavyModelSamplesDuringGuard: safeModels(parsed.heavyModelSamplesDuringGuard),
    loadedModelsAfterGuard: safeModels(parsed.loadedModelsAfterGuard),
    heavyModelsAfterGuard: safeModels(parsed.heavyModelsAfterGuard),
    gpuBefore: safeGpu(parsed.gpuBefore),
    gpuAfter: safeGpu(parsed.gpuAfter),
    vramReleasedMiB: Number.isInteger(Number(parsed.vramReleasedMiB)) ? Number(parsed.vramReleasedMiB) : null,
    observationSeconds: Number.isInteger(Number(parsed.observationSeconds)) ? Number(parsed.observationSeconds) : 0,
  });
}

export function projectSovereignCoreDaemonStatusV1(value, { includeCustodyEvidence = true } = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) return null;
  // One closed leaf serves native parsing, persistence and historical readback.
  // Read only own data properties; getters and inherited claims are not proof.
  const field = (key) => Object.getOwnPropertyDescriptor(value, key)?.value;
  const has = (key) => Object.hasOwn(Object.getOwnPropertyDescriptor(value, key) || {}, 'value');
  const token = (key, pattern, fallback = '') => typeof field(key) === 'string'
    && pattern.test(field(key)) ? field(key) : fallback;
  const boundedNumber = (key, maximum) => typeof field(key) === 'number'
    && Number.isFinite(field(key)) && field(key) >= 0 && field(key) <= maximum ? field(key) : null;
  const optionalBoolean = (key) => typeof field(key) === 'boolean' ? { [key]: field(key) } : {};
  const sourceHead = typeof field('sourceHead') === 'string' ? field('sourceHead').trim().toLowerCase() : '';
  const processCount = field('processInventoryComplete') === true
    && Number.isSafeInteger(field('processCount')) && field('processCount') >= 0 && field('processCount') <= 100
    ? field('processCount') : null;
  const custody = includeCustodyEvidence ? {
    ...Object.assign({}, ...[
      'processInventoryComplete', 'reportedDaemonHealthy', 'singleWriterProven',
      'writerProcessObserved', 'lockOwnerMatchesWriter', 'rescueGenerationPresent',
      'heartbeatFresh', 'busyGraceActive',
    ].map(optionalBoolean)),
    ...(has('processObservationBlocker')
      ? { processObservationBlocker: token('processObservationBlocker', /^[A-Z0-9_:-]{0,120}$/) } : {}),
    ...(has('rescueAttemptCount') ? {
      rescueAttemptCount: Number.isSafeInteger(field('rescueAttemptCount'))
        && field('rescueAttemptCount') >= 0 && field('rescueAttemptCount') <= 1_000_000
        ? field('rescueAttemptCount') : null,
    } : {}),
    ...(has('flywheelCycleAgeSeconds') ? { flywheelCycleAgeSeconds: boundedNumber('flywheelCycleAgeSeconds', 31_536_000) } : {}),
  } : {};
  return Object.freeze({
    available: field('available') === true,
    daemonHealthy: field('daemonHealthy') === true,
    readiness: token('readiness', /^[A-Z_]{1,40}$/, 'UNKNOWN'),
    ...(typeof field('ok') === 'boolean' ? { ok: field('ok') === true && processCount === 1 } : {}),
    ...(has('processCount') ? { processCount } : {}),
    ...(has('wakeState') ? { wakeState: token('wakeState', /^[A-Z_]{1,40}$/, 'UNKNOWN') } : {}),
    ...optionalBoolean('awake'),
    ...optionalBoolean('repairRequired'),
    ...(has('repairReason') ? { repairReason: token('repairReason', /^[A-Z0-9_:-]{0,160}$/) } : {}),
    ...(has('controlPlaneFinalVerdict')
      ? { controlPlaneFinalVerdict: token('controlPlaneFinalVerdict', /^[A-Z0-9_:-]{0,160}$/) } : {}),
    sourceHead: SHA_PATTERN.test(sourceHead) ? sourceHead : '',
    heartbeatAgeSeconds: boundedNumber('heartbeatAgeSeconds', 31_536_000),
    ...custody,
    sovereignCommanderHealthy: field('sovereignCommanderHealthy') === true,
    backendHealthy: field('backendHealthy') === true,
    missionWorkerHealthy: field('missionWorkerHealthy') === true,
    gamingActive: field('gamingActive') === true,
    uiRequired: false,
    sourceMutationAllowed: false,
    schedulerAuthority: false,
    mergeAuthority: false,
    vendorMeterRequired: false,
    remoteCommanderRequired: false,
  });
}

function safeCoreDaemonStatusProjection(value = {}) {
  const raw = text(value?.structuredContent?.stdout);
  let parsed = null;
  try { parsed = raw ? JSON.parse(raw) : null; } catch {}
  if (!parsed || Array.isArray(parsed) || parsed.schemaVersion !== 'stephanos.core-daemon-status.v1') {
    return Object.freeze({ available: false });
  }
  // Only a freshly parsed native response may supply the legacy age fallback.
  // Historical zero may itself be an old null coercion, so the shared leaf
  // never derives a missing heartbeatFresh flag during receipt reprojection.
  return projectSovereignCoreDaemonStatusV1({
    ...parsed, available: true, processCount: parsed.processCount ?? null,
    processInventoryComplete: parsed.processInventoryComplete === true,
    ...(!Object.hasOwn(parsed, 'heartbeatFresh') ? {
      heartbeatFresh: typeof parsed.heartbeatAgeSeconds === 'number'
        && Number.isFinite(parsed.heartbeatAgeSeconds)
        && parsed.heartbeatAgeSeconds >= 0 && parsed.heartbeatAgeSeconds <= 60,
    } : {}),
  });
}

function coreDaemonStatusExecutionEnvelope({ shape, observedBranch, observedHead, result, maintenance }) {
  // Both Core outcomes cross the same producer boundary before the first
  // receipt projection. These identities come from the validated command and
  // the existing Git admission, never the observed Core's possibly stale head.
  const identity = {
    operation: SOVEREIGN_COMMANDER_REMOTE_OPERATION,
    requestId: text(shape.command.requestId),
    expectedHead: shape.expectedHead,
    sourceHead: observedHead,
    branch: observedBranch,
    expectedHeadMatch: observedHead === shape.expectedHead,
  };
  if (shape.command.remoteAction !== 'status-stephanos-core-daemon'
    || observedBranch !== 'main' || !SHA_PATTERN.test(observedHead) || !identity.expectedHeadMatch
    || result.remoteAction !== shape.command.remoteAction
    || Object.hasOwn(result, 'result')
    || Object.entries(identity).some(([key, value]) => Object.hasOwn(result, key) && result[key] !== value)) {
    return fail('SOVEREIGN_COMMANDER_REMOTE_RECEIPT_INVALID', {
      remoteAction: shape.command.remoteAction, publicReceiptSafe: true, secretMaterialReturned: false,
    });
  }
  const operationResult = Object.freeze({
    ...result,
    expectedHead: identity.expectedHead, sourceHead: identity.sourceHead,
    branch: identity.branch, expectedHeadMatch: identity.expectedHeadMatch,
  });
  return Object.freeze({
    ...operationResult,
    verdict: result.ok === true ? 'COMMAND_EXECUTION_COMPLETE' : 'BLOCKED',
    operation: identity.operation, requestId: identity.requestId,
    ...(maintenance ? { maintenance } : {}),
    result: operationResult,
  });
}

function safeProjectSearchProjection(value = {}, query = '') {
  const results = Array.isArray(value?.results) ? value.results : [];
  const safeResults = results.slice(0, 30).flatMap((entry) => {
    const relativePath = text(entry?.relativePath).replaceAll('\\', '/');
    const line = Number(entry?.line);
    const column = Number(entry?.column);
    if (!relativePath
      || relativePath.startsWith('/')
      || relativePath.includes('..')
      || /^[A-Za-z]:/.test(relativePath)
      || relativePath.length > 240
      || !Number.isSafeInteger(line) || line < 1
      || !Number.isSafeInteger(column) || column < 1) return [];
    return [Object.freeze({ relativePath, line, column })];
  });
  return Object.freeze({
    queryHash: createHash('sha256').update(String(query)).digest('hex'),
    resultCount: safeResults.length,
    truncated: value?.truncated === true || results.length > safeResults.length,
    results: Object.freeze(safeResults),
  });
}

function isBoundedCommanderConfig(config = {}) {
  return config?.implementation === 'stephanos-local-node'
    && config?.vendorMeterRequired === false
    && config?.externalSaasRelayRequired === false
    && config?.sourceControlledMaintenanceOnly === true
    && config?.arbitraryUnboundedCommandAllowed === false
    && config?.mergeAuthority === false
    && config?.pcRestartAuthority === false
    && config?.canRunFocusedNodeTests === false;
}

export function validateSovereignCommanderRemoteCommandShape(command = {}) {
  if (text(command?.operation) !== SOVEREIGN_COMMANDER_REMOTE_OPERATION) {
    return Object.freeze({ ok: true, requested: false });
  }
  const unexpectedField = Object.keys(command).find((field) => !ALLOWED_FIELDS.has(field));
  if (unexpectedField) {
    return fail('SOVEREIGN_COMMANDER_REMOTE_FIELD_NOT_ALLOWED', {
      requested: true,
      field: unexpectedField,
    });
  }
  const expectedHead = text(command?.expectedHead).toLowerCase();
  if (!SHA_PATTERN.test(expectedHead)) {
    return fail('SOVEREIGN_COMMANDER_REMOTE_EXPECTED_HEAD_REQUIRED', { requested: true });
  }
  const remoteAction = text(command?.remoteAction);
  const remotePlanFieldPresent = Object.prototype.hasOwnProperty.call(command || {}, 'remotePlan');
  const remotePlanSupplied = Array.isArray(command?.remotePlan);
  if (remotePlanFieldPresent && !remotePlanSupplied) {
    return fail('SOVEREIGN_COMMANDER_REMOTE_PLAN_TYPE_INVALID', { requested: true });
  }
  if (remoteAction && remotePlanFieldPresent) {
    return fail('SOVEREIGN_COMMANDER_REMOTE_ACTION_PLAN_CONFLICT', { requested: true });
  }
  const telemetryPageFieldsPresent = ['telemetryOffset', 'telemetryLimit']
    .some((field) => Object.prototype.hasOwnProperty.call(command || {}, field));
  if (telemetryPageFieldsPresent && (remoteAction !== 'starfield-vr-telemetry-archive' || remotePlanFieldPresent)) {
    return fail('SOVEREIGN_COMMANDER_REMOTE_TELEMETRY_PAGE_FIELDS_NOT_ALLOWED', { requested: true });
  }
  if (remotePlanSupplied) {
    const remotePlan = command.remotePlan.map((value) => text(value));
    if (remotePlan.length < 1 || remotePlan.length > SOVEREIGN_COMMANDER_REMOTE_PLAN_MAX_STEPS) {
      return fail('SOVEREIGN_COMMANDER_REMOTE_PLAN_SIZE_INVALID', {
        requested: true,
        stepCount: remotePlan.length,
      });
    }
    const invalidAction = remotePlan.find((actionId) => (
      actionId === 'status'
      || actionId === GOVERNOR_OBSERVER_ACTION
      || actionId === PRESERVE_DAEMON
      || actionId === 'install-openclaw-history-reader'
      || actionId === 'reviewer-install-preflight'
      || actionId === SPATIAL_PREPARE_ACTION
      || actionId === 'sovereign-windows-reviewer-calibration'
      || actionId === 'search-project'
      || actionId === 'battle-bridge-observe'
      || actionId === 'original-source-custody-census'
      || actionId === 'original-r7-witness-readiness'
      || actionId === 'meter-status'
      || actionId === 'controller-lane-status'
      || actionId === 'cpu-pressure-snapshot'
      || actionId === UI_HEALTH_SNAPSHOT_ACTION
      || actionId === 'publish-controller-activity'
      || actionId === CANONICAL_GIT_WORKTREE_CONFIG_INSPECT_ACTION
      || actionId === CANONICAL_GIT_WORKTREE_CONFIG_ACTION
      || actionId === 'repair-openclaw-chat-tunnel'
      || actionId === 'preservation-converge-pr-branch'
      || !SOVEREIGN_COMMANDER_REMOTE_ACTIONS.includes(actionId)
    ));
    if (invalidAction) {
      return fail('SOVEREIGN_COMMANDER_REMOTE_PLAN_ACTION_NOT_ALLOWED', {
        requested: true,
        remoteAction: invalidAction,
      });
    }
    if (new Set(remotePlan).size !== remotePlan.length) {
      return fail('SOVEREIGN_COMMANDER_REMOTE_PLAN_DUPLICATE_ACTION', { requested: true });
    }
    return Object.freeze({
      ok: true,
      requested: true,
      expectedHead,
      command: Object.freeze({
        ...command,
        expectedHead,
        remoteAction: '',
        remotePlan: Object.freeze(remotePlan),
      }),
    });
  }
  if (!SOVEREIGN_COMMANDER_REMOTE_ACTIONS.includes(remoteAction)) {
    return fail('SOVEREIGN_COMMANDER_REMOTE_ACTION_NOT_ALLOWED', {
      requested: true,
      remoteAction,
    });
  }
  if (remoteAction === PRESERVE_DAEMON && !daemonRequestValid(command)) {
    return fail('DAEMON_PRESERVATION_REQUEST_INVALID', { requested: true });
  }
  if (remoteAction === GOVERNOR_OBSERVER_ACTION && !observerCommandValid(command)) {
    return fail('GOVERNOR_OBSERVER_REQUEST_INVALID', { requested: true });
  }
  // Only the fixed reviewed calibration may accept per-review identity.
  // The outer authenticated mailbox HEAD and repository must agree; a
  // caller-supplied identity cannot create high-risk reviewer authority.
  if (remoteAction === 'sovereign-windows-reviewer-calibration'
    || Object.hasOwn(command, 'reviewIdentity')) {
    if (remoteAction !== 'sovereign-windows-reviewer-calibration') {
      return fail('SOVEREIGN_WINDOWS_CALIBRATION_IDENTITY_ACTION_MISMATCH', { requested: true });
    }
    const identity = validateSovereignWindowsReviewIdentityV1(command.reviewIdentity);
    if (!identity || identity.sourceHead !== expectedHead
      || identity.repository !== text(command.repository)
      || identity.branch !== text(command.branch)) {
      return fail('SOVEREIGN_WINDOWS_CALIBRATION_IDENTITY_UNBOUND', { requested: true });
    }
    return Object.freeze({
      ok: true, requested: true, expectedHead,
      command: Object.freeze({ ...command, expectedHead, remoteAction,
        reviewIdentity: identity }),
    });
  }
  if (remoteAction === 'starfield-vr-telemetry-archive') {
    const exclusiveFields = [
      'searchQuery', 'searchMaxResults', 'controllerActivity',
      'targetPrNumber', 'targetBranch', 'targetHead',
    ];
    if (exclusiveFields.some((field) => Object.prototype.hasOwnProperty.call(command, field))) {
      return fail('SOVEREIGN_COMMANDER_REMOTE_TELEMETRY_PAGE_FIELDS_NOT_ALLOWED', { requested: true });
    }
    const telemetryOffset = command.telemetryOffset ?? 0;
    const telemetryLimit = command.telemetryLimit ?? 4;
    if (!Number.isSafeInteger(telemetryOffset) || telemetryOffset < 0 || telemetryOffset > 1_000_000
      || !Number.isSafeInteger(telemetryLimit) || telemetryLimit < 1 || telemetryLimit > 4) {
      return fail('SOVEREIGN_COMMANDER_REMOTE_TELEMETRY_PAGE_INVALID', { requested: true });
    }
    return Object.freeze({
      ok: true, requested: true, expectedHead,
      command: Object.freeze({ ...command, expectedHead, remoteAction, telemetryOffset, telemetryLimit }),
    });
  }
  const searchFieldPresent = Object.prototype.hasOwnProperty.call(command || {}, 'searchQuery')
    || Object.prototype.hasOwnProperty.call(command || {}, 'searchMaxResults');
  if (remoteAction === 'search-project') {
    const searchQuery = text(command?.searchQuery);
    const searchMaxResults = Number(command?.searchMaxResults ?? 20);
    if (!REMOTE_SEARCH_QUERY.test(searchQuery)) {
      return fail('SOVEREIGN_COMMANDER_REMOTE_SEARCH_QUERY_INVALID', { requested: true });
    }
    if (!Number.isSafeInteger(searchMaxResults) || searchMaxResults < 1 || searchMaxResults > 30) {
      return fail('SOVEREIGN_COMMANDER_REMOTE_SEARCH_LIMIT_INVALID', { requested: true });
    }
    return Object.freeze({
      ok: true,
      requested: true,
      expectedHead,
      command: Object.freeze({ ...command, expectedHead, remoteAction, searchQuery, searchMaxResults }),
    });
  }
  if (searchFieldPresent) {
    return fail('SOVEREIGN_COMMANDER_REMOTE_SEARCH_FIELDS_NOT_ALLOWED', { requested: true });
  }
  const controllerActivityFieldPresent = Object.prototype.hasOwnProperty.call(command || {}, 'controllerActivity');
  const controllerActivityConflictingFields = ['targetPrNumber', 'targetBranch', 'targetHead']
    .some((field) => Object.prototype.hasOwnProperty.call(command || {}, field));
  if (remoteAction === 'publish-controller-activity') {
    if (controllerActivityConflictingFields) {
      return fail('SOVEREIGN_COMMANDER_REMOTE_CONTROLLER_ACTIVITY_FIELDS_NOT_ALLOWED', { requested: true });
    }
    const validatedActivity = validateRemoteControllerActivity(command?.controllerActivity);
    if (!validatedActivity.ok) return validatedActivity;
    return Object.freeze({
      ok: true,
      requested: true,
      expectedHead,
      command: Object.freeze({
        ...command,
        expectedHead,
        remoteAction,
        controllerActivity: validatedActivity.controllerActivity,
      }),
    });
  }
  if (controllerActivityFieldPresent) {
    return fail('SOVEREIGN_COMMANDER_REMOTE_CONTROLLER_ACTIVITY_FIELDS_NOT_ALLOWED', { requested: true });
  }

  const convergenceFieldPresent = ['targetPrNumber', 'targetBranch', 'targetHead']
    .some((field) => Object.prototype.hasOwnProperty.call(command || {}, field));
  if (remoteAction === 'preservation-converge-pr-branch') {
    const targetPrNumber = Number(command?.targetPrNumber);
    const targetBranch = text(command?.targetBranch);
    const targetHead = text(command?.targetHead).toLowerCase();
    const branchSafe = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,159}$/.test(targetBranch)
      && !targetBranch.includes('..')
      && !targetBranch.includes('//')
      && !targetBranch.endsWith('/')
      && !targetBranch.startsWith('refs/')
      && !['main', 'master'].includes(targetBranch.toLowerCase());
    if (!Number.isSafeInteger(targetPrNumber) || targetPrNumber < 1 || targetPrNumber > 999999999) {
      return fail('SOVEREIGN_COMMANDER_REMOTE_TARGET_PR_INVALID', { requested: true });
    }
    if (!branchSafe) return fail('SOVEREIGN_COMMANDER_REMOTE_TARGET_BRANCH_INVALID', { requested: true });
    if (!SHA_PATTERN.test(targetHead) || targetHead === expectedHead) {
      return fail('SOVEREIGN_COMMANDER_REMOTE_TARGET_HEAD_INVALID', { requested: true });
    }
    return Object.freeze({
      ok: true,
      requested: true,
      expectedHead,
      command: Object.freeze({
        ...command,
        expectedHead,
        remoteAction,
        targetPrNumber,
        targetBranch,
        targetHead,
      }),
    });
  }
  if (convergenceFieldPresent) {
    return fail('SOVEREIGN_COMMANDER_REMOTE_CONVERGENCE_FIELDS_NOT_ALLOWED', { requested: true });
  }
  return Object.freeze({
    ok: true,
    requested: true,
    expectedHead,
    command: Object.freeze({ ...command, expectedHead, remoteAction }),
  });
}

export function isTerminalizableSovereignCommanderRemoteBlocker(value) {
  return new Set([
    'DAEMON_PRESERVATION_REQUEST_INVALID',
    'GOVERNOR_OBSERVER_REQUEST_INVALID',
    'SOVEREIGN_COMMANDER_REMOTE_FIELD_NOT_ALLOWED',
    'SOVEREIGN_COMMANDER_REMOTE_EXPECTED_HEAD_REQUIRED',
    'SOVEREIGN_COMMANDER_REMOTE_ACTION_NOT_ALLOWED',
    'SOVEREIGN_COMMANDER_REMOTE_ACTION_PLAN_CONFLICT',
    'SOVEREIGN_COMMANDER_REMOTE_PLAN_TYPE_INVALID',
    'SOVEREIGN_COMMANDER_REMOTE_PLAN_SIZE_INVALID',
    'SOVEREIGN_COMMANDER_REMOTE_PLAN_ACTION_NOT_ALLOWED',
    'SOVEREIGN_COMMANDER_REMOTE_PLAN_DUPLICATE_ACTION',
    'SOVEREIGN_COMMANDER_REMOTE_PLAN_DEADLINE_EXCEEDED',
    'SOVEREIGN_COMMANDER_REMOTE_SEARCH_QUERY_INVALID',
    'SOVEREIGN_COMMANDER_REMOTE_SEARCH_LIMIT_INVALID',
    'SOVEREIGN_COMMANDER_REMOTE_SEARCH_FIELDS_NOT_ALLOWED',
    'SOVEREIGN_COMMANDER_REMOTE_TELEMETRY_PAGE_FIELDS_NOT_ALLOWED',
    'SOVEREIGN_COMMANDER_REMOTE_TELEMETRY_PAGE_INVALID',
    'SOVEREIGN_COMMANDER_REMOTE_CONTROLLER_ACTIVITY_INVALID',
    'SOVEREIGN_COMMANDER_REMOTE_CONTROLLER_ACTIVITY_TOO_LARGE',
    'SOVEREIGN_COMMANDER_REMOTE_CONTROLLER_ACTIVITY_SCHEMA_INVALID',
    'SOVEREIGN_COMMANDER_REMOTE_CONTROLLER_ACTIVITY_CONTROLLER_INVALID',
    'SOVEREIGN_COMMANDER_REMOTE_CONTROLLER_ACTIVITY_RUN_INVALID',
    'SOVEREIGN_COMMANDER_REMOTE_CONTROLLER_ACTIVITY_ENABLEMENT_INVALID',
    'SOVEREIGN_COMMANDER_REMOTE_CONTROLLER_ACTIVITY_STATE_INVALID',
    'SOVEREIGN_COMMANDER_REMOTE_CONTROLLER_ACTIVITY_ARRAY_INVALID',
    'SOVEREIGN_COMMANDER_REMOTE_CONTROLLER_ACTIVITY_COUNT_INVALID',
    'SOVEREIGN_COMMANDER_REMOTE_CONTROLLER_ACTIVITY_MATERIAL_PROOF_REQUIRED',
    'SOVEREIGN_COMMANDER_REMOTE_CONTROLLER_ACTIVITY_FIELDS_NOT_ALLOWED',
    'SOVEREIGN_COMMANDER_REMOTE_TARGET_PR_INVALID',
    'SOVEREIGN_COMMANDER_REMOTE_TARGET_BRANCH_INVALID',
    'SOVEREIGN_COMMANDER_REMOTE_TARGET_HEAD_INVALID',
    'SOVEREIGN_COMMANDER_REMOTE_CONVERGENCE_FIELDS_NOT_ALLOWED',
  ]).has(text(value));
}

/**
 * #3109: constant-vocabulary native Island diagnostic. It examines only the
 * fixed process identity, exit status and closed-world marker shape, and NEVER
 * publishes stdout, stderr, process arguments, paths, environment or tokens.
 * It grants no source mutation authority, even when the marker is positive.
 */
export function diagnoseRescueIslandNativeReceiptInvalidV1({
  envelope, expectedAction, projection, positive, negative,
  rawMaintenance, mcpError = false,
} = {}) {
  if (expectedAction !== 'rescue-island-readonly-boundary')
    return 'ISLAND_NATIVE_ACTION_NOT_ALLOWED';
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)
      || Object.keys(envelope).length === 0) {
    // Classify only fixed native Commander runner denials. Raw process,
    // path, task identity and untrusted exception data remain private.
    let observation = rawMaintenance;
    for (let depth = 0; depth < 5; depth += 1) {
      if (!observation || typeof observation !== 'object'
        || Array.isArray(observation)) break;
      if (observation.ok === false
        && observation.finalVerdict === 'SOVEREIGN_COMMANDER_EXECUTION_BLOCKED') {
        const known = observation.command?.blockers;
        if (Array.isArray(known) && known.every(item => typeof item === 'string')) {
          if (known.includes('trusted-repository-root-required'))
            return 'ISLAND_NATIVE_TRUSTED_REPOSITORY_ROOT_UNAVAILABLE';
          if (known.includes('sovereign-commander-process-not-registered'))
            return 'ISLAND_NATIVE_FIXED_ACTION_NOT_REGISTERED';
        }
        return 'ISLAND_NATIVE_COMMAND_BLOCKED_BEFORE_RUN';
      }
      if (observation.ok === false
        && observation.finalVerdict === 'SOVEREIGN_COMMANDER_EXECUTION_FAILED'
        && observation.command?.plan?.processId === expectedAction
        && !Number.isInteger(observation.structuredContent?.status)) {
        return 'ISLAND_NATIVE_RUNNER_FAILED_WITHOUT_EXIT_STATUS';
      }
      observation = observation.structuredContent;
    }
    return mcpError === true
      ? 'ISLAND_NATIVE_MCP_REJECTED_OR_UNAVAILABLE'
      : 'ISLAND_NATIVE_ENVELOPE_NOT_OBSERVED';
  }
  if (envelope?.command?.plan?.processId !== expectedAction)
    return 'ISLAND_NATIVE_PROCESS_BINDING_INVALID';
  const status = envelope?.structuredContent?.status;
  if (!Number.isInteger(status)) return 'ISLAND_NATIVE_EXIT_STATUS_UNAVAILABLE';
  const stdout = envelope?.structuredContent?.stdout;
  if (typeof stdout !== 'string') return 'ISLAND_NATIVE_STDOUT_UNAVAILABLE';
  if (Buffer.byteLength(stdout, 'utf8') > 4096)
    return 'ISLAND_NATIVE_STDOUT_TOO_LARGE';
  const lines = stdout.trimEnd().split(/\r?\n/);
  if (lines.length !== 1) return 'ISLAND_NATIVE_STDOUT_LINES_INVALID';
  if (!lines[0].startsWith('RESCUE_ISLAND_BOUNDARY_PROBE_RESULT='))
    return 'ISLAND_NATIVE_MARKER_NOT_OBSERVED';
  if (!positive && !negative) return 'ISLAND_NATIVE_MARKER_REJECTED';
  if (negative) return 'ISLAND_NATIVE_DENIAL_ENVELOPE_INVALID';
  if (positive && status !== 0) return 'ISLAND_NATIVE_POSITIVE_EXIT_MISMATCH';
  if (positive && (projection?.ok !== true
      || projection?.finalVerdict !== 'SOVEREIGN_COMMANDER_COMMAND_COMPLETED'
      || !PROOF_HASH_PATTERN.test(projection?.proofHash || '')
      || projection?.processId !== expectedAction
      || projection?.status !== 0))
    return 'ISLAND_NATIVE_SUCCESS_ENVELOPE_INVALID';
  return 'ISLAND_NATIVE_BOUNDARY_INCONSISTENT';
}


const CANONICAL_GIT_WORKTREE_CONFIG_INSPECT_ACTION = 'inspect-canonical-git-worktree-config';
const CANONICAL_GIT_WORKTREE_CONFIG_ACTION = 'repair-canonical-git-worktree-config';

// A registration namespace is not a registration. Inspect at most one entry
// under the already-authenticated canonical .git directory; never resolve or
// expose linked paths, delete metadata, or infer writer/lease ownership.
export function inspectCanonicalLinkedWorktreeMetadataV1(repositoryRoot, {
  lstatFn = lstatSync,
  openDirectoryFn = opendirSync,
} = {}) {
  const metadataPath = resolve(repositoryRoot, '.git', 'worktrees');
  const result = state => Object.freeze({ state,
    linkedWorktreesExcluded: state === 'ABSENT' || state === 'EMPTY' });
  let before;
  try { before = lstatFn(metadataPath); }
  catch (error) { return result(error?.code === 'ENOENT' ? 'ABSENT' : 'UNPROVEN'); }
  if (!before.isDirectory() || before.isSymbolicLink()) return result('UNPROVEN');
  let directory;
  try {
    directory = openDirectoryFn(metadataPath);
    if (directory.readSync() !== null) return result('PRESENT');
    const after = lstatFn(metadataPath);
    if (!after.isDirectory() || after.isSymbolicLink()
        || ['dev', 'ino', 'mode', 'mtimeMs', 'ctimeMs'].some(key => before[key] !== after[key])) {
      return result('UNPROVEN');
    }
    return result('EMPTY');
  } catch { return result('UNPROVEN'); }
  finally { if (directory) { try { directory.closeSync(); } catch { /* read verdict remains conservative */ } } }
}

function linkedMetadataBlocker(evidence) {
  return evidence?.linkedWorktreesExcluded === true
    && ['ABSENT', 'EMPTY'].includes(evidence.state) ? ''
    : evidence?.state === 'PRESENT'
      ? 'CANONICAL_GIT_WORKTREE_CONFIG_LINKED_WORKTREES_PRESENT'
      : 'CANONICAL_GIT_WORKTREE_CONFIG_LINKED_METADATA_UNPROVEN';
}

function finiteGitConfigRepairFailure(blocker, details = {}) {
  return Object.freeze({
    ok: false,
    blocker,
    mutationPerformed: false,
    ...details,
  });
}

export function inspectCanonicalGitWorktreeConfigV1({
  repositoryRoot = fixedRepositoryRoot(),
  expectedHead = '',
  platform = process.platform,
  environment = process.env,
  spawnSyncFn = spawnSync,
  inspectTopologyFn = inspectBattleBridgeGitTopology,
  existsFn = existsSync,
  inspectLinkedMetadataFn = inspectCanonicalLinkedWorktreeMetadataV1,
  remainingTimeoutMsFn = () => 10_000,
} = {}) {
  const normalizedHead = text(expectedHead).toLowerCase();
  const held = (blocker, details = {}) => Object.freeze({
    ok: false,
    blocker,
    inspectionComplete: false,
    safeForFixedUnset: false,
    mutationPerformed: false,
    readOnly: true,
    sourceMutationAllowed: false,
    gitConfigurationMutationAllowed: false,
    arbitraryShellAllowed: false,
    rawPathsReturned: false,
    rawConfigValuesReturned: false,
    publicReceiptSafe: true,
    secretMaterialReturned: false,
    ...details,
  });
  if (!SHA_PATTERN.test(normalizedHead)) {
    return held('CANONICAL_GIT_WORKTREE_CONFIG_EXPECTED_HEAD_REQUIRED');
  }

  let git;
  try {
    git = resolveBattleBridgeGitExecution({ platform, environment });
  } catch {
    return held('CANONICAL_GIT_WORKTREE_CONFIG_GIT_UNAVAILABLE');
  }
  const canonicalPrefix = [
    ...git.fixedConfigArgs,
    ...battleBridgeCanonicalRepositoryArgs(repositoryRoot),
  ];
  const nextProbeTimeoutMs = () => {
    let remaining = 0;
    try { remaining = Number(remainingTimeoutMsFn()); } catch { return 0; }
    if (!Number.isFinite(remaining) || remaining <= 0) return 0;
    return Math.max(1, Math.min(10_000, Math.floor(remaining)));
  };
  const deadlineResult = () => Object.freeze({
    ok: false,
    status: null,
    stdout: '',
    deadlineExceeded: true,
  });
  const captureCanonical = (args) => {
    const timeout = nextProbeTimeoutMs();
    if (timeout <= 0) return deadlineResult();
    const result = spawnSyncFn(git.executable, [...canonicalPrefix, ...args], {
      cwd: repositoryRoot,
      env: git.environment,
      encoding: 'utf8',
      shell: false,
      windowsHide: true,
      timeout,
      maxBuffer: 64 * 1024,
    });
    return Object.freeze({
      ok: !result?.error && result?.status === 0,
      status: Number.isInteger(result?.status) ? result.status : null,
      stdout: String(result?.stdout || ''),
      deadlineExceeded: false,
    });
  };
  const head = captureCanonical(['rev-parse', 'HEAD']);
  const branch = captureCanonical(['branch', '--show-current']);
  if (head.deadlineExceeded || branch.deadlineExceeded) {
    return held('CANONICAL_GIT_WORKTREE_CONFIG_INSPECTION_DEADLINE_EXCEEDED');
  }
  if (!head.ok || text(head.stdout).toLowerCase() !== normalizedHead
      || !branch.ok || text(branch.stdout) !== 'main') {
    return held('CANONICAL_GIT_WORKTREE_CONFIG_SOURCE_IDENTITY_CHANGED');
  }

  if (nextProbeTimeoutMs() <= 0) {
    return held('CANONICAL_GIT_WORKTREE_CONFIG_INSPECTION_DEADLINE_EXCEEDED');
  }
  const topology = inspectTopologyFn(repositoryRoot);
  if (topology?.ok !== true) {
    return held('CANONICAL_GIT_WORKTREE_CONFIG_TOPOLOGY_UNPROVEN');
  }

  const metadataBlocker = linkedMetadataBlocker(inspectLinkedMetadataFn(repositoryRoot));
  if (metadataBlocker) return held(metadataBlocker);
  const records = Object.freeze([
    Object.freeze({ root: repositoryRoot, locked: false, prunable: false }),
  ]);

  const localConfig = captureCanonical(['config', '--local', '--null', '--list']);
  if (localConfig.deadlineExceeded) {
    return held('CANONICAL_GIT_WORKTREE_CONFIG_INSPECTION_DEADLINE_EXCEEDED', {
      registeredWorktreeCount: records.length,
    });
  }
  if (!localConfig.ok) return held('CANONICAL_GIT_WORKTREE_CONFIG_READ_FAILED');
  const policy = validateBattleBridgeLocalGitConfiguration(localConfig.stdout);
  const riskCategories = Object.freeze(
    (Array.isArray(policy?.diagnostic?.riskCategories) ? policy.diagnostic.riskCategories : [])
      .slice(0, 16),
  );

  const configured = captureCanonical([
    'config', '--local', '--null', '--get-all', 'extensions.worktreeConfig',
  ]);
  let extensionValues = [];
  let extensionValueState = 'ABSENT';
  if (configured.deadlineExceeded) {
    return held('CANONICAL_GIT_WORKTREE_CONFIG_INSPECTION_DEADLINE_EXCEEDED', {
      registeredWorktreeCount: records.length,
      riskCategories,
    });
  }
  if (configured.ok) {
    const raw = configured.stdout.endsWith('\0')
      ? configured.stdout.slice(0, -1) : configured.stdout;
    extensionValues = raw.split('\0');
    if (extensionValues.length > 1) extensionValueState = 'MULTIPLE';
    else if (extensionValues[0]?.toLowerCase() === 'true') extensionValueState = 'TRUE';
    else if (extensionValues[0]?.toLowerCase() === 'false') extensionValueState = 'FALSE';
    else extensionValueState = 'OTHER';
  } else if (configured.status !== 1) {
    return held('CANONICAL_GIT_WORKTREE_CONFIG_VALUE_UNPROVEN', {
      registeredWorktreeCount: records.length,
      riskCategories,
    });
  }

  let worktreeConfigFileCount = 0;
  let nonEmptyWorktreeConfigFileCount = 0;
  let worktreeConfigEntryCount = 0;
  let allWorktreeConfigsObserved = true;
  const worktreeConfigPath = resolve(repositoryRoot, '.git', 'config.worktree');
  if (existsFn(worktreeConfigPath)) {
    worktreeConfigFileCount = 1;
    const config = captureCanonical([
      'config', '--file', worktreeConfigPath, '--null', '--list',
    ]);
    if (config.deadlineExceeded) {
      return held('CANONICAL_GIT_WORKTREE_CONFIG_INSPECTION_DEADLINE_EXCEEDED', {
        registeredWorktreeCount: records.length,
        riskCategories,
        worktreeConfigFileCount,
        nonEmptyWorktreeConfigFileCount,
        worktreeConfigEntryCount,
      });
    }
    if (!config.ok) {
      return held('CANONICAL_GIT_WORKTREE_CONFIG_CONTENT_UNPROVEN', {
        registeredWorktreeCount: records.length,
        riskCategories,
        worktreeConfigFileCount,
      });
    }
    const entries = config.stdout.split('\0').filter(Boolean);
    worktreeConfigEntryCount = entries.length;
    if (entries.length > 0) nonEmptyWorktreeConfigFileCount = 1;
  }

  const linkedWorktreeCount = Math.max(0, records.length - 1);
  const lockedWorktreeCount = records.filter(record => record.locked).length;
  const prunableWorktreeCount = records.filter(record => record.prunable).length;
  const originCount = text(policy?.diagnostic?.originCount) || 'UNKNOWN';
  const originMatch = text(policy?.diagnostic?.originMatch) || 'UNKNOWN';
  const soleExpectedRisk = policy?.blocker === 'CANONICAL_GIT_CONFIGURATION_INVALID'
    && riskCategories.length === 1
    && riskCategories[0] === 'EXTENSIONS_WORKTREE_CONFIG';
  const safeForFixedUnset = topology?.ok === true
    && originCount === 'ONE'
    && originMatch === 'CANONICAL'
    && soleExpectedRisk
    && extensionValues.length === 1
    && extensionValueState === 'TRUE'
    && records.length === 1
    && linkedWorktreeCount === 0
    && lockedWorktreeCount === 0
    && prunableWorktreeCount === 0
    && allWorktreeConfigsObserved
    && worktreeConfigEntryCount === 0;

  const observation = Object.freeze({
    schemaVersion: 'stephanos.canonical-git-worktree-config-inspection.v1',
    ok: true,
    inspectionComplete: true,
    sourceHead: normalizedHead,
    canonicalTopologyProven: true,
    canonicalGitConfigurationValid: policy?.ok === true,
    originCount,
    originMatch,
    riskCategories,
    extensionValueCount: extensionValues.length,
    extensionValueState,
    registeredWorktreeCount: records.length,
    linkedWorktreeCount,
    lockedWorktreeCount,
    prunableWorktreeCount,
    worktreeConfigFileCount,
    nonEmptyWorktreeConfigFileCount,
    worktreeConfigEntryCount,
    allWorktreeConfigsObserved,
    safeForFixedUnset,
    mutationPerformed: false,
    readOnly: true,
    sourceMutationAllowed: false,
    gitConfigurationMutationAllowed: false,
    arbitraryShellAllowed: false,
    rawPathsReturned: false,
    rawConfigValuesReturned: false,
    publicReceiptSafe: true,
    secretMaterialReturned: false,
    finalVerdict: policy?.ok === true
      ? 'CANONICAL_GIT_WORKTREE_CONFIG_INSPECTION_CANONICAL'
      : safeForFixedUnset
        ? 'CANONICAL_GIT_WORKTREE_CONFIG_INSPECTION_REPAIR_ELIGIBLE'
        : 'CANONICAL_GIT_WORKTREE_CONFIG_INSPECTION_REPAIR_HELD',
  });
  return observation;
}

export function repairCanonicalGitWorktreeConfigV1({
  repositoryRoot = fixedRepositoryRoot(),
  expectedHead = '',
  platform = process.platform,
  environment = process.env,
  spawnSyncFn = spawnSync,
  inspectTopologyFn = inspectBattleBridgeGitTopology,
  existsFn = existsSync,
  inspectLinkedMetadataFn = inspectCanonicalLinkedWorktreeMetadataV1,
} = {}) {
  const normalizedHead = text(expectedHead).toLowerCase();
  if (!SHA_PATTERN.test(normalizedHead)) {
    return finiteGitConfigRepairFailure('CANONICAL_GIT_WORKTREE_CONFIG_EXPECTED_HEAD_REQUIRED');
  }

  let git;
  try {
    git = resolveBattleBridgeGitExecution({ platform, environment });
  } catch {
    return finiteGitConfigRepairFailure('CANONICAL_GIT_WORKTREE_CONFIG_GIT_UNAVAILABLE');
  }
  const prefix = [
    ...git.fixedConfigArgs,
    ...battleBridgeCanonicalRepositoryArgs(repositoryRoot),
  ];
  const capture = (args) => {
    const result = spawnSyncFn(git.executable, [...prefix, ...args], {
      cwd: repositoryRoot,
      env: git.environment,
      encoding: 'utf8',
      shell: false,
      windowsHide: true,
      timeout: 10_000,
      maxBuffer: 64 * 1024,
    });
    return Object.freeze({
      ok: !result?.error && result?.status === 0,
      status: Number.isInteger(result?.status) ? result.status : null,
      stdout: String(result?.stdout || ''),
    });
  };

  const beforeHead = capture(['rev-parse', 'HEAD']);
  const branch = capture(['branch', '--show-current']);
  if (!beforeHead.ok || text(beforeHead.stdout).toLowerCase() !== normalizedHead
      || !branch.ok || text(branch.stdout) !== 'main') {
    return finiteGitConfigRepairFailure('CANONICAL_GIT_WORKTREE_CONFIG_SOURCE_IDENTITY_CHANGED');
  }

  const topology = inspectTopologyFn(repositoryRoot);
  if (topology?.ok !== true) {
    return finiteGitConfigRepairFailure('CANONICAL_GIT_WORKTREE_CONFIG_TOPOLOGY_UNPROVEN');
  }

  const metadataBlocker = linkedMetadataBlocker(inspectLinkedMetadataFn(repositoryRoot));
  if (metadataBlocker) return finiteGitConfigRepairFailure(metadataBlocker);

  const beforeConfig = capture(['config', '--local', '--null', '--list']);
  if (!beforeConfig.ok) {
    return finiteGitConfigRepairFailure('CANONICAL_GIT_WORKTREE_CONFIG_READ_FAILED');
  }
  const beforeProof = validateBattleBridgeLocalGitConfiguration(beforeConfig.stdout);
  if (beforeProof.ok === true) {
    return Object.freeze({
      ok: true,
      blocker: '',
      mutationPerformed: false,
      finalVerdict: 'CANONICAL_GIT_CONFIGURATION_ALREADY_VALID',
      riskCategoriesBefore: Object.freeze([]),
      canonicalAfter: true,
    });
  }

  const categories = Array.isArray(beforeProof?.diagnostic?.riskCategories)
    ? beforeProof.diagnostic.riskCategories : [];
  if (beforeProof.blocker !== 'CANONICAL_GIT_CONFIGURATION_INVALID'
      || beforeProof?.diagnostic?.originCount !== 'ONE'
      || beforeProof?.diagnostic?.originMatch !== 'CANONICAL'
      || categories.length !== 1
      || categories[0] !== 'EXTENSIONS_WORKTREE_CONFIG') {
    return finiteGitConfigRepairFailure('CANONICAL_GIT_WORKTREE_CONFIG_SCOPE_MISMATCH', {
      riskCategoriesBefore: Object.freeze(categories.slice(0, 8)),
    });
  }

  const configured = capture(['config', '--local', '--null', '--get-all', 'extensions.worktreeConfig']);
  const configuredRaw = configured.ok ? configured.stdout : '';
  const configuredValues = configured.ok
    ? (configuredRaw.endsWith('\0') ? configuredRaw.slice(0, -1) : configuredRaw).split('\0') : [];
  if (!configured.ok || configuredValues.length !== 1
      || configuredValues[0].toLowerCase() !== 'true') {
    return finiteGitConfigRepairFailure('CANONICAL_GIT_WORKTREE_CONFIG_VALUE_UNEXPECTED');
  }

  const worktreeConfigPath = resolve(repositoryRoot, '.git', 'config.worktree');
  let worktreeEntries = [];
  if (existsFn(worktreeConfigPath)) {
    const worktreeConfig = capture(['config', '--file', worktreeConfigPath, '--null', '--list']);
    if (!worktreeConfig.ok) {
      return finiteGitConfigRepairFailure('CANONICAL_GIT_WORKTREE_CONFIG_CONTENT_UNPROVEN');
    }
    worktreeEntries = worktreeConfig.stdout.split('\0').filter(Boolean);
  }
  if (worktreeEntries.length !== 0) {
    return finiteGitConfigRepairFailure('CANONICAL_GIT_WORKTREE_CONFIG_CONTENT_PRESENT');
  }

  // Recheck after the config/value probes: a newly registered worker holds
  // this repair. This is not a claim of hostile privileged-writer exclusion.
  const finalMetadataBlocker = linkedMetadataBlocker(inspectLinkedMetadataFn(repositoryRoot));
  if (finalMetadataBlocker) return finiteGitConfigRepairFailure(finalMetadataBlocker);
  const unset = capture(['config', '--local', '--unset-all', 'extensions.worktreeConfig']);
  if (!unset.ok) {
    return finiteGitConfigRepairFailure('CANONICAL_GIT_WORKTREE_CONFIG_UNSET_FAILED');
  }

  const afterConfig = capture(['config', '--local', '--null', '--list']);
  const afterHead = capture(['rev-parse', 'HEAD']);
  if (!afterConfig.ok || !afterHead.ok || text(afterHead.stdout).toLowerCase() !== normalizedHead) {
    return finiteGitConfigRepairFailure('CANONICAL_GIT_WORKTREE_CONFIG_POSTCONDITION_UNPROVEN', {
      mutationPerformed: true,
    });
  }
  const afterProof = validateBattleBridgeLocalGitConfiguration(afterConfig.stdout);
  if (afterProof.ok !== true) {
    return finiteGitConfigRepairFailure('CANONICAL_GIT_WORKTREE_CONFIG_POSTCONDITION_INVALID', {
      mutationPerformed: true,
    });
  }

  return Object.freeze({
    ok: true,
    blocker: '',
    mutationPerformed: true,
    finalVerdict: 'CANONICAL_GIT_WORKTREE_CONFIG_REPAIRED',
    riskCategoriesBefore: Object.freeze(['EXTENSIONS_WORKTREE_CONFIG']),
    canonicalAfter: true,
  });
}

export async function executeSovereignCommanderRemoteOnBattleBridge(command = {}, options = {}) {
  const shape = validateSovereignCommanderRemoteCommandShape(command);
  if (!shape.ok || !shape.requested) return shape;

  const env = options?.env || process.env;
  const repositoryRoot = fixedRepositoryRoot(env);
  const tokenPath = fixedTokenPath(env);
  const spawnSyncFn = typeof options?.spawnSyncFn === 'function' ? options.spawnSyncFn : spawnSync;
  const readFileFn = typeof options?.readFileFn === 'function' ? options.readFileFn : readFile;
  const fetchFn = typeof options?.fetchFn === 'function' ? options.fetchFn : globalThis.fetch;
  const ensureRuntimeFn = typeof options?.ensureRuntimeFn === 'function'
    ? options.ensureRuntimeFn
    : ensureSovereignCommanderRuntime;
  const networkTimeoutMs = sovereignCommanderRemoteNetworkTimeoutMs(
    shape.command,
    options?.networkTimeoutMs,
  );
  const nowFn = typeof options?.nowFn === 'function' ? options.nowFn : Date.now;
  const remotePlanRequested = Array.isArray(shape.command.remotePlan);
  // Start the total receipt-liveness budget before any source identity, Commander
  // recycle, health, MCP setup or maintenance work. The parent outbox guard gives
  // the child 15 minutes; plans get eight minutes total so a bounded terminal
  // receipt still has generous publication margin.
  // A single action previously had only per-MCP-call timeouts. Several slow
  // setup calls could cumulatively exceed the parent's 15-minute child guard
  // and leave ACCEPTED without a terminal receipt. Bound the full operation
  // (single action OR plan) to eight minutes, from source identity onward.
  const planStartedAtMs = Number(nowFn());
  const remainingPlanTimeoutMs = (perCallTimeoutMs = networkTimeoutMs) => (
    sovereignCommanderRemotePlanStepTimeoutMs({
      startedAtMs: planStartedAtMs,
      nowMs: Number(nowFn()),
      perCallTimeoutMs,
    })
  );
  const planDeadlineFailure = (details = {}) => fail(
    remotePlanRequested
      ? 'SOVEREIGN_COMMANDER_REMOTE_PLAN_DEADLINE_EXCEEDED'
      : 'SOVEREIGN_COMMANDER_REMOTE_ACTION_DEADLINE_EXCEEDED',
    {
      ...(remotePlanRequested ? {
        stepIndex: 0,
        remotePlan: shape.command.remotePlan,
        stepCount: 0,
        completedSteps: Object.freeze([]),
      } : {}),
      remoteAction: remotePlanRequested ? shape.command.remotePlan[0] : shape.command.remoteAction,
      publicReceiptSafe: true,
      secretMaterialReturned: false,
      ...details,
    },
  );
  const boundedPlanFetch = remotePlanRequested
    ? async (url, fetchOptions = {}) => {
      const remainingMs = remainingPlanTimeoutMs(networkTimeoutMs);
      if (remainingMs <= 0) {
        const error = new Error('SOVEREIGN_COMMANDER_REMOTE_PLAN_DEADLINE_EXCEEDED');
        error.name = 'AbortError';
        error.code = 'ABORT_ERR';
        throw error;
      }
      const exchange = await fetchTextWithDeadline(fetchFn, url, fetchOptions, remainingMs);
      const response = exchange.response;
      const bodyText = exchange.bodyText;
      return Object.freeze({
        ok: response.ok,
        status: response.status,
        headers: response.headers,
        json: async () => {
          try { return bodyText ? JSON.parse(bodyText) : null; } catch { return null; }
        },
        text: async () => bodyText,
      });
    }
    : fetchFn;

  const branch = run(spawnSyncFn, GIT, ['-C', repositoryRoot, 'branch', '--show-current']);
  const head = run(spawnSyncFn, GIT, ['-C', repositoryRoot, 'rev-parse', 'HEAD']);
  const observedBranch = text(branch.stdout);
  const observedHead = text(head.stdout).toLowerCase();
  if (!branch.ok || !head.ok) return fail('SOVEREIGN_COMMANDER_REMOTE_SOURCE_IDENTITY_UNAVAILABLE');
  if (observedBranch !== 'main') return fail('SOVEREIGN_COMMANDER_REMOTE_CANONICAL_BRANCH_REQUIRED', { observedBranch });
  if (observedHead !== shape.expectedHead) {
    return fail('SOVEREIGN_COMMANDER_REMOTE_HEAD_MISMATCH', {
      expectedHead: shape.expectedHead,
      observedHead,
    });
  }


  if (shape.command.remoteAction === PRESERVE_DAEMON) return preserveCoreDaemon(shape.command);
  if (shape.command.remoteAction === GOVERNOR_OBSERVER_ACTION) {
    return launchGovernorObserver(shape.command);
  }

  if (shape.command.remoteAction === CANONICAL_GIT_WORKTREE_CONFIG_INSPECT_ACTION) {
    const inspection = inspectCanonicalGitWorktreeConfigV1({
      repositoryRoot,
      expectedHead: observedHead,
      platform: process.platform,
      environment: env,
      spawnSyncFn,
      remainingTimeoutMsFn: () => remainingPlanTimeoutMs(10_000),
    });
    if (!inspection.ok) {
      if (inspection.blocker === 'CANONICAL_GIT_WORKTREE_CONFIG_INSPECTION_DEADLINE_EXCEEDED') {
        return planDeadlineFailure({
          inspectionComplete: false,
          registeredWorktreeCount: inspection.registeredWorktreeCount ?? null,
          riskCategories: inspection.riskCategories || Object.freeze([]),
        });
      }
      return fail(inspection.blocker, {
        remoteAction: CANONICAL_GIT_WORKTREE_CONFIG_INSPECT_ACTION,
        sourceHead: observedHead,
        expectedHeadMatch: true,
        registeredWorktreeCount: inspection.registeredWorktreeCount ?? null,
        riskCategories: inspection.riskCategories || Object.freeze([]),
        gitConfigurationMutationPerformed: false,
        sourceMutationAllowed: false,
        arbitraryShellAllowed: false,
        mergeAuthority: false,
        pcRestartAuthority: false,
        publicReceiptSafe: true,
        secretMaterialReturned: false,
      });
    }
    const result = Object.freeze({
      ok: true,
      finalVerdict: inspection.finalVerdict,
      remoteAction: CANONICAL_GIT_WORKTREE_CONFIG_INSPECT_ACTION,
      sourceHead: observedHead,
      expectedHeadMatch: true,
      canonicalGitWorktreeConfigInspection: inspection,
      proofHash: createHash('sha256').update(JSON.stringify({
        sourceHead: observedHead,
        remoteAction: CANONICAL_GIT_WORKTREE_CONFIG_INSPECT_ACTION,
        canonicalGitConfigurationValid: inspection.canonicalGitConfigurationValid,
        riskCategories: inspection.riskCategories,
        extensionValueCount: inspection.extensionValueCount,
        extensionValueState: inspection.extensionValueState,
        registeredWorktreeCount: inspection.registeredWorktreeCount,
        linkedWorktreeCount: inspection.linkedWorktreeCount,
        lockedWorktreeCount: inspection.lockedWorktreeCount,
        prunableWorktreeCount: inspection.prunableWorktreeCount,
        worktreeConfigFileCount: inspection.worktreeConfigFileCount,
        nonEmptyWorktreeConfigFileCount: inspection.nonEmptyWorktreeConfigFileCount,
        worktreeConfigEntryCount: inspection.worktreeConfigEntryCount,
        allWorktreeConfigsObserved: inspection.allWorktreeConfigsObserved,
        safeForFixedUnset: inspection.safeForFixedUnset,
      })).digest('hex'),
      readOnly: true,
      gitConfigurationMutationPerformed: false,
      sourceMutationAllowed: false,
      arbitraryShellAllowed: false,
      mergeAuthority: false,
      pcRestartAuthority: false,
      vendorMeterRequired: false,
      externalSaasRelayRequired: false,
      publicReceiptSafe: true,
      secretMaterialReturned: false,
    });
    return Object.freeze({
      ...result,
      verdict: 'COMMAND_EXECUTION_COMPLETE',
      operation: SOVEREIGN_COMMANDER_REMOTE_OPERATION,
      requestId: text(shape.command.requestId),
      result,
    });
  }

  if (shape.command.remoteAction === CANONICAL_GIT_WORKTREE_CONFIG_ACTION) {
    const repair = repairCanonicalGitWorktreeConfigV1({
      repositoryRoot,
      expectedHead: observedHead,
      platform: process.platform,
      environment: env,
      spawnSyncFn,
    });
    if (!repair.ok) {
      return fail(repair.blocker, {
        remoteAction: CANONICAL_GIT_WORKTREE_CONFIG_ACTION,
        sourceHead: observedHead,
        expectedHeadMatch: true,
        riskCategoriesBefore: repair.riskCategoriesBefore || Object.freeze([]),
        gitConfigurationMutationPerformed: repair.mutationPerformed === true,
        sourceMutationAllowed: false,
        arbitraryShellAllowed: false,
        mergeAuthority: false,
        pcRestartAuthority: false,
        publicReceiptSafe: true,
        secretMaterialReturned: false,
      });
    }
    const result = Object.freeze({
      ok: true,
      finalVerdict: repair.finalVerdict,
      remoteAction: CANONICAL_GIT_WORKTREE_CONFIG_ACTION,
      sourceHead: observedHead,
      expectedHeadMatch: true,
      gitConfigurationMutationPerformed: repair.mutationPerformed === true,
      gitConfigurationMutationScope: 'extensions.worktreeConfig-only',
      riskCategoriesBefore: repair.riskCategoriesBefore,
      canonicalGitConfigurationValid: repair.canonicalAfter === true,
      proofHash: createHash('sha256').update(JSON.stringify({
        sourceHead: observedHead,
        remoteAction: CANONICAL_GIT_WORKTREE_CONFIG_ACTION,
        mutationPerformed: repair.mutationPerformed === true,
        canonicalAfter: repair.canonicalAfter === true,
      })).digest('hex'),
      sourceMutationAllowed: false,
      arbitraryShellAllowed: false,
      mergeAuthority: false,
      pcRestartAuthority: false,
      vendorMeterRequired: false,
      externalSaasRelayRequired: false,
      publicReceiptSafe: true,
      secretMaterialReturned: false,
    });
    return Object.freeze({
      ...result,
      verdict: 'COMMAND_EXECUTION_COMPLETE',
      operation: SOVEREIGN_COMMANDER_REMOTE_OPERATION,
      requestId: text(shape.command.requestId),
      result,
    });
  }

  // The canonical owner-attested GitHub mailbox already supplies fixed authority.
  // Sample directly in this existing process, not by recycling the long-lived
  // Commander: diagnostic observation must never start a repair guardian.
  if (shape.command.remoteAction === 'original-source-custody-census') {
    // Single fixed unprivileged sampler. Never execute the mutable checkout
    // script or accept user-supplied process IDs, paths, launch arguments or keys.
    const committed = run(spawnSyncFn, GIT, [
      '-C', repositoryRoot, 'show', observedHead + ':' + ORIGINAL_CUSTODY_CENSUS_SCRIPT,
    ], { timeout: 10_000, maxBuffer: 12 * 1024 });
    const sourceBytes = committed.stdout;
    // EncodedCommand has no script file path: explicitly bind PSScriptRoot to
    // the canonical repository's scripts/windows directory. The committed
    // census body is appended verbatim; no checkout copy can be swapped in.
    const rootBase64 = Buffer.from(repositoryRoot, 'utf16le').toString('base64');
    const fixedPrelude = '$script:PSScriptRoot = Join-Path ([Text.Encoding]::Unicode.GetString([Convert]::FromBase64String("'
      + rootBase64 + '"))) "scripts\\windows"\r\n';
    const encoded = committed.ok && sourceBytes.length > 0 && sourceBytes.length <= 12_000
      ? Buffer.from(fixedPrelude + sourceBytes, 'utf16le').toString('base64') : '';
    if (!encoded || encoded.length > 32_000) return fail(
      'SOVEREIGN_CUSTODY_CENSUS_COMMITTED_SOURCE_UNAVAILABLE',
      { publicReceiptSafe: true, secretMaterialReturned: false },
    );
    const sampled = run(spawnSyncFn, CPU_SNAPSHOT_POWERSHELL, [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-EncodedCommand', encoded,
    ], { timeout: 25_000, maxBuffer: 16 * 1024 });
    let rawCensus = null;
    try {
      if (sampled.ok && sampled.stdout.length <= 8_000) rawCensus = JSON.parse(sampled.stdout);
    } catch {}
    const custody = inspectOriginalSourceCustodyCensusV1(rawCensus);
    if (!sampled.ok || custody.observable !== true
      || custody.finalVerdict !== 'ORIGINAL_SOURCE_CUSTODY_HOLD') {
      return fail('SOVEREIGN_CUSTODY_CENSUS_UNTRUSTED_OR_STALE', {
        publicReceiptSafe: true, secretMaterialReturned: false,
      });
    }
    const inspection = Object.freeze({
      originalLeaseId: 'critical-2962-elastic-goal-r7-lease',
      inspectedAtUtc: rawCensus.inspectedAtUtc,
      checkoutPresent: rawCensus.checkoutPresent,
      aclReadable: rawCensus.aclReadable,
      candidateProcessCount: rawCensus.candidateProcessCount,
      stephanosScheduledTaskCount: rawCensus.stephanosScheduledTaskCount,
      blockers: custody.blockers,
      historicalExecutionOutcome: 'UNKNOWN',
      independentWindowsExclusionProven: false,
      independentOperatorApprovalProven: false,
      leaseReleaseAuthorized: false,
      sourceMutationAuthorized: false,
      finalVerdict: 'ORIGINAL_SOURCE_CUSTODY_HOLD',
    });
    const result = Object.freeze({
      ok: true,
      finalVerdict: 'SOVEREIGN_CUSTODY_CENSUS_OBSERVED_HOLD',
      remoteAction: 'original-source-custody-census',
      sourceHead: observedHead,
      inspection,
      proofHash: createHash('sha256')
        .update(JSON.stringify({ sourceHead: observedHead, inspection })).digest('hex'),
      readOnly: true, publicReceiptSafe: true, secretMaterialReturned: false,
      originalLeaseReleased: false, privilegedWindowsWitnessCommissioned: false,
      sourceMutationAllowed: false, arbitraryShellAllowed: false,
      mergeAuthority: false, vendorMeterRequired: false,
    });
    return Object.freeze({
      ...result, verdict: 'COMMAND_EXECUTION_COMPLETE',
      operation: SOVEREIGN_COMMANDER_REMOTE_OPERATION,
      requestId: text(shape.command.requestId), result,
    });
  }

  if (shape.command.remoteAction === 'original-r7-witness-readiness') {
    // Only the exact committed sampler may run. No caller inputs, script paths,
    // admin action or arbitrary shell is accepted by this route.
    const committed = run(spawnSyncFn, GIT, [
      '-C', repositoryRoot, 'show', observedHead + ':' + ORIGINAL_R7_READINESS_SCRIPT,
    ], { timeout: 10_000, maxBuffer: 12 * 1024 });
    const sourceBytes = committed.stdout;
    const rootBase64 = Buffer.from(repositoryRoot, 'utf16le').toString('base64');
    const fixedPrelude = '$script:PSScriptRoot = Join-Path ([Text.Encoding]::Unicode.GetString([Convert]::FromBase64String("'
      + rootBase64 + '"))) "scripts\\windows"\r\n';
    const encoded = committed.ok && sourceBytes.length > 0 && sourceBytes.length <= 12_000
      ? Buffer.from(fixedPrelude + sourceBytes, 'utf16le').toString('base64') : '';
    if (!encoded || encoded.length > 32_000) return fail(
      'SOVEREIGN_R7_READINESS_COMMITTED_SOURCE_UNAVAILABLE',
      { publicReceiptSafe: true, secretMaterialReturned: false },
    );
    const sampled = run(spawnSyncFn, CPU_SNAPSHOT_POWERSHELL, [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-EncodedCommand', encoded,
    ], { timeout: 25_000, maxBuffer: 16 * 1024 });
    let raw = null;
    try {
      if (sampled.ok && sampled.stdout.length <= 8_000) raw = JSON.parse(sampled.stdout);
    } catch {}
    const readiness = projectOriginalR7WitnessCommissioningAuditV1(raw);
    if (!sampled.ok || readiness.observable !== true
      || readiness.finalVerdict !== 'ORIGINAL_R7_WINDOWS_WITNESS_NOT_COMMISSIONED') {
      return fail('SOVEREIGN_R7_READINESS_UNTRUSTED_OR_STALE', {
        publicReceiptSafe: true, secretMaterialReturned: false,
      });
    }
    const observation = Object.freeze({
      observedAtUtc: raw.observedAtUtc,
      servicePresent: readiness.servicePresent,
      serviceStatus: readiness.serviceStatus,
      publisherTaskPresent: readiness.publisherTaskPresent,
      publisherTaskState: readiness.publisherTaskState,
      publisherLastResultClass: readiness.publisherLastResultClass,
      publisherOriginalWriterAuthenticated: false,
      blockers: readiness.blockers,
      historicalOutcome: 'UNKNOWN',
      authenticatedWitness: false,
      physicalPickupProven: false,
      leaseReleaseAuthority: false,
      sourceMutationAuthority: false,
      finalVerdict: readiness.finalVerdict,
    });
    const result = Object.freeze({
      ok: true, remoteAction: 'original-r7-witness-readiness',
      finalVerdict: 'SOVEREIGN_R7_READINESS_OBSERVED_HOLD',
      sourceHead: observedHead, witnessReadiness: observation,
      proofHash: createHash('sha256')
        .update(JSON.stringify({ sourceHead: observedHead, observation })).digest('hex'),
      readOnly: true, publicReceiptSafe: true, secretMaterialReturned: false,
      originalLeaseReleased: false, privilegedWindowsWitnessCommissioned: false,
      sourceMutationAllowed: false, arbitraryShellAllowed: false,
      mergeAuthority: false, vendorMeterRequired: false,
    });
    return Object.freeze({
      ...result, verdict: 'COMMAND_EXECUTION_COMPLETE',
      operation: SOVEREIGN_COMMANDER_REMOTE_OPERATION,
      requestId: text(shape.command.requestId), result,
    });
  }

  if (shape.command.remoteAction === UI_HEALTH_SNAPSHOT_ACTION) {
    const held = (blocker) => fail(blocker, {
      remoteAction: UI_HEALTH_SNAPSHOT_ACTION, readOnly: true,
      publicReceiptSafe: true, secretMaterialReturned: false,
    });
    // Execute only the authenticated head's complete immutable collector blob.
    // The existing fixed environment suppresses hooks, replacements, lazy fetch
    // and Node preload options. No checkout module, MCP or repair is invoked.
    let git;
    try { git = resolveBattleBridgeGitExecution({ environment: env }); }
    catch { return held('SOVEREIGN_COMMANDER_REMOTE_UI_HEALTH_SOURCE_UNAVAILABLE'); }
    const prefix = [...git.fixedConfigArgs, ...battleBridgeCanonicalRepositoryArgs(repositoryRoot)];
    const capture = (args) => {
      const timeout = remainingPlanTimeoutMs(5_000);
      if (timeout <= 0) throw new Error('UI_HEALTH_DEADLINE');
      return run(spawnSyncFn, git.executable, [...prefix, ...args], {
        cwd: repositoryRoot, env: git.environment, timeout, maxBuffer: 16 * 1024,
      });
    };
    let committed, collectorBlob, source, sample, sourceSha256;
    try {
      const beforeHead = capture(['rev-parse', '--verify', 'HEAD']);
      const beforeBranch = capture(['branch', '--show-current']);
      if (!beforeHead.ok || text(beforeHead.stdout) !== shape.expectedHead
        || !beforeBranch.ok || text(beforeBranch.stdout) !== 'main') {
        return held('SOVEREIGN_COMMANDER_REMOTE_UI_HEALTH_SOURCE_CHANGED');
      }
      committed = capture(['rev-parse', '--verify', observedHead + ':' + UI_HEALTH_SNAPSHOT_SOURCE]);
      collectorBlob = text(committed.stdout);
      if (!committed.ok || !SHA_PATTERN.test(collectorBlob)) {
        return held('SOVEREIGN_COMMANDER_REMOTE_UI_HEALTH_SOURCE_UNAVAILABLE');
      }
      const content = capture(['cat-file', 'blob', collectorBlob]);
      const bytes = Buffer.from(content.stdout, 'utf8');
      if (!content.ok || bytes.length < 1 || bytes.length > 16 * 1024
        || createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex') !== collectorBlob) {
        return held('SOVEREIGN_COMMANDER_REMOTE_UI_HEALTH_SOURCE_UNAVAILABLE');
      }
      source = content.stdout;
      sourceSha256 = createHash('sha256').update(bytes).digest('hex');
      const timeout = remainingPlanTimeoutMs(8_000);
      if (timeout <= 0) return planDeadlineFailure();
      sample = run(spawnSyncFn, process.execPath, ['--input-type=module', '-'], {
        cwd: repositoryRoot, env: createBattleBridgeMinimalChildEnvironment(env),
        input: source + '\nconst uiHealthSnapshot = await collectUiHealthSnapshotV1();\n'
          + 'if (!uiHealthSnapshot) throw new Error("UI_HEALTH_OBSERVATION_INVALID");\n'
          + 'process.stdout.write(JSON.stringify(uiHealthSnapshot) + "\\n");\n',
        timeout, maxBuffer: 8 * 1024,
      });
      const afterHead = capture(['rev-parse', '--verify', 'HEAD']);
      const afterBranch = capture(['branch', '--show-current']);
      if (!afterHead.ok || text(afterHead.stdout) !== shape.expectedHead
        || !afterBranch.ok || text(afterBranch.stdout) !== 'main') {
        return held('SOVEREIGN_COMMANDER_REMOTE_UI_HEALTH_SOURCE_CHANGED');
      }
    } catch { return held('SOVEREIGN_COMMANDER_REMOTE_UI_HEALTH_SOURCE_UNAVAILABLE'); }
    const uiHealthSnapshot = sample.ok
      ? safeUiHealthSnapshotProjection({ structuredContent: { stdout: sample.stdout } }, UI_HEALTH_SNAPSHOT_ACTION)
      : null;
    if (!uiHealthSnapshot) return held('SOVEREIGN_COMMANDER_REMOTE_UI_HEALTH_RECEIPT_INVALID');
    const result = Object.freeze({
      ok: true, finalVerdict: 'SOVEREIGN_COMMANDER_REMOTE_UI_HEALTH_OBSERVED',
      remoteAction: UI_HEALTH_SNAPSHOT_ACTION, sourceHead: observedHead,
      proofHash: createHash('sha256').update(JSON.stringify({
        sourceHead: observedHead, collectorBlob, sourceSha256, uiHealthSnapshot,
      })).digest('hex'),
      uiHealthSnapshot, executionSurface: 'canonical-sovereign-mailbox-fixed-sampler',
      readOnly: true, vendorMeterRequired: false, externalSaasRelayRequired: false,
      arbitraryShellAllowed: false, sourceMutationAllowed: false,
      mergeAuthority: false, pcRestartAuthority: false,
      publicReceiptSafe: true, secretMaterialReturned: false,
    });
    return Object.freeze({
      ...result, verdict: 'COMMAND_EXECUTION_COMPLETE',
      operation: SOVEREIGN_COMMANDER_REMOTE_OPERATION,
      requestId: text(shape.command.requestId), result,
    });
  }

  if (shape.command.remoteAction === 'cpu-pressure-snapshot') {
    // Read exactly the blob from the SHA-approved immutable Git tree.
    // Never execute a checkout pathname: diff --quiet can be bypassed by
    // skip-worktree/assume-unchanged and has a time-of-check/use race.
    const committedScript = run(spawnSyncFn, GIT, [
      '-C', repositoryRoot, 'show', observedHead + ':' + CPU_SNAPSHOT_SCRIPT,
    ], { timeout: 10_000, maxBuffer: 12 * 1024 });
    const source = committedScript.stdout;
    const encodedSource = committedScript.ok && source.length > 0 && source.length <= 12_000
      ? Buffer.from(source, 'utf16le').toString('base64')
      : '';
    if (!encodedSource || encodedSource.length > 28_000) {
      return fail('SOVEREIGN_COMMANDER_REMOTE_CPU_COMMITTED_SCRIPT_UNAVAILABLE', {
        remoteAction: 'cpu-pressure-snapshot',
        publicReceiptSafe: true,
        secretMaterialReturned: false,
      });
    }
    const sampled = run(spawnSyncFn, CPU_SNAPSHOT_POWERSHELL, [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-EncodedCommand', encodedSource,
    ], { timeout: 25_000, maxBuffer: 32 * 1024 });
    const cpuPressure = sampled.ok
      ? safeCpuPressureSnapshotProjection({
        structuredContent: { stdout: sampled.stdout },
      }, 'cpu-pressure-snapshot')
      : null;
    if (!cpuPressure) {
      return fail('SOVEREIGN_COMMANDER_REMOTE_CPU_SNAPSHOT_RECEIPT_INVALID', {
        remoteAction: 'cpu-pressure-snapshot',
        sampleStatus: sampled.status,
        readOnly: true,
        publicReceiptSafe: true,
        secretMaterialReturned: false,
      });
    }
    const result = Object.freeze({
      ok: true,
      finalVerdict: 'SOVEREIGN_COMMANDER_REMOTE_CPU_SNAPSHOT_COMPLETE',
      remoteAction: 'cpu-pressure-snapshot',
      sourceHead: shape.expectedHead,
      proofHash: createHash('sha256')
        .update(JSON.stringify({ sourceHead: observedHead, cpuPressure }))
        .digest('hex'),
      cpuPressure,
      executionSurface: 'canonical-sovereign-mailbox-fixed-sampler',
      vendorMeterRequired: false,
      externalSaasRelayRequired: false,
      arbitraryShellAllowed: false,
      mergeAuthority: false,
      pcRestartAuthority: false,
      publicReceiptSafe: true,
      secretMaterialReturned: false,
    });
    return Object.freeze({
      ...result,
      verdict: 'COMMAND_EXECUTION_COMPLETE',
      operation: SOVEREIGN_COMMANDER_REMOTE_OPERATION,
      requestId: text(shape.command.requestId),
      result,
    });
  }

  // repair-stephanos may need to recycle a stale Commander capability. Do that
  // from the mailbox process before opening an MCP session so the repair cannot
  // terminate the HTTP process that is carrying its own in-flight request.
  // The same safety rule applies when repair-stephanos is one step inside a plan.
  if (sovereignCommanderRepairEnvelopeRequired(shape.command)) {
    const preflightBudgetMs = remainingPlanTimeoutMs(
      remotePlanRequested ? SOVEREIGN_COMMANDER_REMOTE_PLAN_TOTAL_TIMEOUT_MS : networkTimeoutMs,
    );
    if (preflightBudgetMs <= 0) return planDeadlineFailure();
    const runtimeSettlement = await settleWithinDeadline(ensureRuntimeFn({
      fetchFn: boundedPlanFetch,
      spawnSyncFn,
      repoRoot: repositoryRoot,
    }), preflightBudgetMs);
    if (runtimeSettlement.timedOut === true && remotePlanRequested) {
      return planDeadlineFailure();
    }
    if (runtimeSettlement.timedOut === true) {
      return fail('SOVEREIGN_COMMANDER_REMOTE_RUNTIME_PREFLIGHT_FAILED', {
        remoteAction: shape.command.remoteAction,
        runtimeBlocker: 'SOVEREIGN_COMMANDER_RUNTIME_PREFLIGHT_TIMEOUT',
        runtimeBootstrapAttempted: false,
        staleCapabilityRecycleRequested: false,
        publicReceiptSafe: true,
        secretMaterialReturned: false,
      });
    }
    if (runtimeSettlement.error && remotePlanRequested
      && (runtimeSettlement.error?.name === 'AbortError'
        || runtimeSettlement.error?.code === 'ABORT_ERR'
        || text(runtimeSettlement.error?.message) === 'SOVEREIGN_COMMANDER_REMOTE_PLAN_DEADLINE_EXCEEDED')) {
      return planDeadlineFailure();
    }
    if (runtimeSettlement.error) {
      return fail('SOVEREIGN_COMMANDER_REMOTE_RUNTIME_PREFLIGHT_FAILED', {
        remoteAction: shape.command.remoteAction,
        runtimeBlocker: 'SOVEREIGN_COMMANDER_RUNTIME_PREFLIGHT_FAILED',
        runtimeBootstrapAttempted: false,
        staleCapabilityRecycleRequested: false,
        publicReceiptSafe: true,
        secretMaterialReturned: false,
      });
    }
    const runtime = runtimeSettlement.value;
    if (runtime?.ok !== true) {
      return fail('SOVEREIGN_COMMANDER_REMOTE_RUNTIME_PREFLIGHT_FAILED', {
        remoteAction: shape.command.remoteAction,
        runtimeBlocker: text(runtime?.blocker).slice(0, 160),
        runtimeBootstrapAttempted: runtime?.bootstrapAttempted === true,
        staleCapabilityRecycleRequested: runtime?.staleCapabilityRecycleRequested === true,
        publicReceiptSafe: true,
        secretMaterialReturned: false,
      });
    }
  }

  let health;
  try {
    const healthTimeoutMs = remainingPlanTimeoutMs(Math.min(networkTimeoutMs, 15_000));
    if (healthTimeoutMs <= 0) return planDeadlineFailure();
    const exchange = await fetchTextWithDeadline(
      fetchFn,
      HEALTH_URL,
      { method: 'GET' },
      healthTimeoutMs,
    );
    let parsedHealth = null;
    try { parsedHealth = exchange.bodyText ? JSON.parse(exchange.bodyText) : null; } catch {}
    health = exchange.response.ok ? parsedHealth : null;
  } catch {
    health = null;
  }
  if (health?.ok !== true || health?.service !== 'stephanos-sovereign-commander') {
    return fail('SOVEREIGN_COMMANDER_REMOTE_HEALTH_REQUIRED');
  }

  let token = '';
  try { token = text(await readFileFn(tokenPath, 'utf8')); } catch {}
  if (token.length < 32) return fail('SOVEREIGN_COMMANDER_REMOTE_TOKEN_UNAVAILABLE');
  const callMcp = (message, sessionId = '', timeoutMs = networkTimeoutMs) => {
    const resolvedTimeoutMs = remainingPlanTimeoutMs(timeoutMs);
    if (resolvedTimeoutMs <= 0) {
      return Promise.resolve(Object.freeze({
        ok: false,
        status: 0,
        sessionId: '',
        body: null,
        transportTimedOut: false,
        planDeadlineExceeded: true,
        planBudgetLimited: true,
      }));
    }
    return postMcp(fetchFn, token, message, sessionId, resolvedTimeoutMs).then((result) => Object.freeze({
      ...result,
      planDeadlineExceeded: false,
      planBudgetLimited: remotePlanRequested && resolvedTimeoutMs < boundedRemoteNetworkTimeoutMs(timeoutMs),
    }));
  };

  const initialize = await callMcp({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: PROTOCOL_VERSION,
      clientInfo: { name: 'battle-bridge-mobile-ingress', version: '1.0.0' },
      capabilities: {},
    },
  });
  const sessionId = initialize.sessionId;
  if (initialize.planDeadlineExceeded === true
    || (initialize.transportTimedOut === true && initialize.planBudgetLimited === true)) {
    return planDeadlineFailure();
  }
  if (!initialize.ok || !sessionId) {
    return fail('SOVEREIGN_COMMANDER_REMOTE_MCP_INITIALIZE_FAILED', { status: initialize.status });
  }

  const initialized = await callMcp({
    jsonrpc: '2.0',
    method: 'notifications/initialized',
    params: {},
  }, sessionId);
  if (initialized.planDeadlineExceeded === true
    || (initialized.transportTimedOut === true && initialized.planBudgetLimited === true)) {
    return planDeadlineFailure();
  }
  if (!initialized.ok) {
    return fail('SOVEREIGN_COMMANDER_REMOTE_MCP_INITIALIZED_FAILED', { status: initialized.status });
  }

  const listed = await callMcp({
    jsonrpc: '2.0',
    id: 2,
    method: 'tools/list',
    params: {},
  }, sessionId);
  if (listed.planDeadlineExceeded === true
    || (listed.transportTimedOut === true && listed.planBudgetLimited === true)) {
    return planDeadlineFailure();
  }
  const tools = Array.isArray(listed.body?.result?.tools)
    ? listed.body.result.tools.map((tool) => text(tool?.name))
    : [];
  // Prove the *served* archive capability. Source availability does not mean
  // a stale running MCP service can execute that source's new action.
  const archiveDedicatedAdvertised = tools.includes('starfield_vr_telemetry_archive');
  const archiveActionRequested = shape.command.remoteAction === 'starfield-vr-telemetry-archive';
  if (!listed.ok
    || !tools.includes('get_config')
    || !tools.includes('maintenance_action')
    || (shape.command.remoteAction === 'search-project' && !tools.includes('search_project'))) {
    return fail('SOVEREIGN_COMMANDER_REMOTE_TOOL_SURFACE_INVALID');
  }

  const configCall = await callMcp({
    jsonrpc: '2.0',
    id: 3,
    method: 'tools/call',
    params: { name: 'get_config', arguments: {} },
  }, sessionId);
  if (configCall.planDeadlineExceeded === true
    || (configCall.transportTimedOut === true && configCall.planBudgetLimited === true)) {
    return planDeadlineFailure();
  }
  const config = mcpStructuredPayload(configCall);
  if (!configCall.ok || !isBoundedCommanderConfig(config)) {
    return fail('SOVEREIGN_COMMANDER_REMOTE_CONFIG_POSTURE_INVALID');
  }
  if (archiveActionRequested && !archiveDedicatedAdvertised) {
    return fail('SOVEREIGN_COMMANDER_REMOTE_STARFIELD_VR_ARCHIVE_SERVED_TOOL_MISSING', {
      remoteAction: shape.command.remoteAction,
      dedicatedToolAdvertised: false,
      fixedMaintenanceFallbackSelected: false,
      runtimeRefreshRequired: true,
      sourceMutationAllowed: false,
      publicReceiptSafe: true,
      secretMaterialReturned: false,
    });
  }

  if (shape.command.remoteAction === 'private-mcp-parity-proof') {
    // The owner-approved public command only selects a *fixed* read-only test.
    // The private authenticated MCP session, token and local paths never leave
    // the Battle Bridge. Never project result content or input paths publicly.
    const filePath = resolve(repositoryRoot, 'scripts', 'sovereign-commander-mcp.mjs');
    const batchSchema = listed.body?.result?.tools?.find((tool) => tool?.name === 'read_multiple_files');
    const metadataSchema = listed.body?.result?.tools?.find((tool) => tool?.name === 'get_file_info');
    const advertised = batchSchema?.annotations?.readOnlyHint === true
      && batchSchema?.annotations?.destructiveHint === false
      && batchSchema?.inputSchema?.properties?.paths?.maxItems === 8
      && batchSchema?.inputSchema?.properties?.length?.maximum === 200
      && metadataSchema?.annotations?.readOnlyHint === true
      && metadataSchema?.annotations?.destructiveHint === false
      && metadataSchema?.inputSchema?.required?.length === 1
      && metadataSchema?.inputSchema?.required?.[0] === 'path';
    if (!advertised) {
      return fail('SOVEREIGN_PRIVATE_MCP_CAPABILITIES_NOT_ADVERTISED', {
        batchReadAdvertised: Boolean(batchSchema),
        metadataAdvertised: Boolean(metadataSchema),
        publicReceiptSafe: true,
        secretMaterialReturned: false,
      });
    }
    const metadataCall = await callMcp({
      jsonrpc: '2.0', id: 4, method: 'tools/call',
      params: { name: 'get_file_info', arguments: { path: filePath } },
    }, sessionId, 15_000);
    const metadataEnvelope = sovereignCommanderCompletionEnvelope(metadataCall);
    const metadata = mcpStructuredPayload(metadataCall);
    const metadataProven = metadataCall.ok
      && metadataEnvelope.ok === true
      && PROOF_HASH_PATTERN.test(text(metadataEnvelope.proofHash))
      && metadata.type === 'FILE'
      && Number.isSafeInteger(metadata.bytes) && metadata.bytes > 0
      && text(metadata.path) === filePath;
    if (!metadataProven) return fail('SOVEREIGN_PRIVATE_MCP_METADATA_CALL_UNPROVEN', {
      readOnly: true, publicReceiptSafe: true, secretMaterialReturned: false,
    });
    const batchCall = await callMcp({
      jsonrpc: '2.0', id: 5, method: 'tools/call',
      params: { name: 'read_multiple_files', arguments: { paths: [filePath], offset: 0, length: 1 } },
    }, sessionId, 15_000);
    const batchEnvelope = sovereignCommanderCompletionEnvelope(batchCall);
    const batch = mcpStructuredPayload(batchCall);
    const batchProven = batchCall.ok
      && batchEnvelope.ok === true
      && PROOF_HASH_PATTERN.test(text(batchEnvelope.proofHash))
      && batch.totalFiles === 1
      && Array.isArray(batch.files) && batch.files.length === 1
      && batch.files[0]?.path === filePath
      && batch.files[0]?.content === '#!/usr/bin/env node'
      && batch.files[0]?.truncated === false
      && batch.files[0]?.offset === 0
      && batch.files[0]?.length === 1;
    if (!batchProven) return fail('SOVEREIGN_PRIVATE_MCP_BATCH_READ_CALL_UNPROVEN', {
      metadataCallProven: true, readOnly: true,
      publicReceiptSafe: true, secretMaterialReturned: false,
    });
    const outcome = Object.freeze({
      ok: true,
      finalVerdict: 'SOVEREIGN_PRIVATE_MCP_PARITY_PROVEN',
      remoteAction: 'private-mcp-parity-proof',
      sourceHead: shape.expectedHead,
      toolListProven: true,
      metadataCallProven: true,
      batchReadCallProven: true,
      toolCount: tools.length,
      proofHash: createHash('sha256').update(JSON.stringify({
        head: shape.expectedHead,
        metadataProofHash: text(metadataEnvelope.proofHash),
        batchProofHash: text(batchEnvelope.proofHash),
        capabilityVersion: text(health.capabilityVersion),
      })).digest('hex'),
      localAuthenticatedMcp: true,
      readOnly: true,
      publicReceiptSafe: true,
      secretMaterialReturned: false,
      privateFileContentReturned: false,
      privateFilePathReturned: false,
      arbitraryShellAllowed: false,
      mergeAuthority: false,
      pcRestartAuthority: false,
      sourceMutationAllowed: false,
      vendorMeterRequired: false,
    });
    return Object.freeze({
      ...outcome, verdict: 'COMMAND_EXECUTION_COMPLETE',
      operation: SOVEREIGN_COMMANDER_REMOTE_OPERATION,
      requestId: text(shape.command.requestId), result: outcome,
    });
  }

  if (shape.command.remoteAction === 'status') {
    const statusResult = Object.freeze({
      ok: true,
      finalVerdict: 'SOVEREIGN_COMMANDER_REMOTE_STATUS_COMPLETE',
      remoteAction: 'status',
      sourceHead: shape.expectedHead,
      healthReady: true,
      authenticatedMcpReady: true,
      continuousRepairGuardian: projectSovereignContinuousRepairGuardianStatus(health.continuousRepairGuardian),
      implementation: 'stephanos-local-node',
      sourceControlledMaintenanceOnly: true,
      arbitraryUnboundedCommandAllowed: false,
      mergeAuthority: false,
      pcRestartAuthority: false,
      vendorMeterRequired: false,
      externalSaasRelayRequired: false,
      publicReceiptSafe: true,
      secretMaterialReturned: false,
    });
    return Object.freeze({
      ...statusResult,
      verdict: 'COMMAND_EXECUTION_COMPLETE',
      operation: SOVEREIGN_COMMANDER_REMOTE_OPERATION,
      requestId: text(shape.command.requestId),
      result: statusResult,
    });
  }

  if (shape.command.remoteAction === 'search-project') {
    const searchCall = await callMcp({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: {
        name: 'search_project',
        arguments: {
          query: shape.command.searchQuery,
          maxResults: shape.command.searchMaxResults,
        },
      },
    }, sessionId);
    const completion = sovereignCommanderCompletionEnvelope(searchCall);
    const rawSearch = completion?.structuredContent;
    if (!searchCall.ok
      || completion?.ok !== true
      || completion?.finalVerdict !== 'SOVEREIGN_COMMANDER_COMMAND_COMPLETED'
      || !PROOF_HASH_PATTERN.test(text(completion?.proofHash))) {
      return fail('SOVEREIGN_COMMANDER_REMOTE_SEARCH_FAILED', {
        status: searchCall.status,
        publicReceiptSafe: true,
        secretMaterialReturned: false,
      });
    }
    const projection = safeProjectSearchProjection(rawSearch, shape.command.searchQuery);
    const searchResult = Object.freeze({
      ok: true,
      finalVerdict: 'SOVEREIGN_COMMANDER_REMOTE_PROJECT_SEARCH_COMPLETE',
      remoteAction: 'search-project',
      sourceHead: shape.expectedHead,
      proofHash: text(completion.proofHash).toLowerCase(),
      queryHash: projection.queryHash,
      resultCount: projection.resultCount,
      truncated: projection.truncated,
      results: projection.results,
      vendorMeterRequired: false,
      externalSaasRelayRequired: false,
      arbitraryShellAllowed: false,
      mergeAuthority: false,
      pcRestartAuthority: false,
      publicReceiptSafe: true,
      secretMaterialReturned: false,
      fileContentsReturned: false,
    });
    return Object.freeze({
      ...searchResult,
      verdict: 'COMMAND_EXECUTION_COMPLETE',
      operation: SOVEREIGN_COMMANDER_REMOTE_OPERATION,
      requestId: text(shape.command.requestId),
      result: searchResult,
    });
  }

  if (remotePlanRequested) {
    const completedSteps = [];
    for (let index = 0; index < shape.command.remotePlan.length; index += 1) {
      const actionId = shape.command.remotePlan[index];
      const stepTimeoutMs = sovereignCommanderRemotePlanStepTimeoutMs({
        startedAtMs: planStartedAtMs,
        nowMs: Number(nowFn()),
        perCallTimeoutMs: networkTimeoutMs,
      });
      if (stepTimeoutMs <= 0) {
        return fail('SOVEREIGN_COMMANDER_REMOTE_PLAN_DEADLINE_EXCEEDED', {
          stepIndex: index,
          remoteAction: actionId,
          remotePlan: shape.command.remotePlan,
          stepCount: completedSteps.length,
          completedSteps: Object.freeze(completedSteps),
          publicReceiptSafe: true,
          secretMaterialReturned: false,
        });
      }
      const actionCall = await callMcp({
        jsonrpc: '2.0',
        id: 4 + index,
        method: 'tools/call',
        params: {
          name: 'maintenance_action',
          arguments: { actionId },
        },
      }, sessionId, stepTimeoutMs);
      if (!actionCall.ok) {
        if (actionCall.planDeadlineExceeded === true
          || (actionCall.transportTimedOut === true && actionCall.planBudgetLimited === true)
          || (actionCall.transportTimedOut === true && stepTimeoutMs < networkTimeoutMs)) {
          return fail('SOVEREIGN_COMMANDER_REMOTE_PLAN_DEADLINE_EXCEEDED', {
            stepIndex: index,
            remoteAction: actionId,
            remotePlan: shape.command.remotePlan,
            stepCount: completedSteps.length,
            completedSteps: Object.freeze(completedSteps),
            publicReceiptSafe: true,
            secretMaterialReturned: false,
          });
        }
        return fail('SOVEREIGN_COMMANDER_REMOTE_PLAN_STEP_FAILED', {
          stepIndex: index,
          remoteAction: actionId,
          remotePlan: shape.command.remotePlan,
          stepCount: completedSteps.length,
          status: actionCall.status,
          completedSteps: Object.freeze(completedSteps),
          publicReceiptSafe: true,
          secretMaterialReturned: false,
        });
      }
      const fleetMaintenanceFailure = safeFleetMaintenanceFailureProjection(
        actionCall.body?.result?.structuredContent, actionId);
      if (fleetMaintenanceFailure) {
        return fail('SOVEREIGN_COMMANDER_REMOTE_PLAN_STEP_FAILED', {
          stepIndex: index, remoteAction: actionId, remotePlan: shape.command.remotePlan,
          stepCount: completedSteps.length, completedSteps: Object.freeze(completedSteps),
          ...fleetMaintenanceFailure,
          publicReceiptSafe: true, secretMaterialReturned: false,
        });
      }
      const boundedFailure = safeMaintenanceFailureProjection(
        actionCall.body?.result?.structuredContent,
        actionId,
      );
      const fleetSupervisor = actionId === FLEET_SUPERVISOR_ACTION
        ? safeFleetSupervisorExecutionProjection(actionCall.body?.result?.structuredContent) : null;
      if (actionId === FLEET_SUPERVISOR_ACTION && !fleetSupervisor) {
        return fail('SOVEREIGN_COMMANDER_REMOTE_PLAN_RECEIPT_INVALID', {
          stepIndex: index, remoteAction: actionId, remotePlan: shape.command.remotePlan,
          stepCount: completedSteps.length, completedSteps: Object.freeze(completedSteps),
          executionBlocker: 'FLEET_SUPERVISOR_TERMINAL_RECEIPT_INVALID',
          publicReceiptSafe: true, secretMaterialReturned: false,
        });
      }
      if (boundedFailure) {
        return fail('SOVEREIGN_COMMANDER_REMOTE_PLAN_STEP_FAILED', {
          stepIndex: index,
          remoteAction: actionId,
          remotePlan: shape.command.remotePlan,
          stepCount: completedSteps.length,
          status: boundedFailure.status,
          processId: boundedFailure.processId,
          errorCode: boundedFailure.errorCode,
          executionBlocker: fleetSupervisor ? 'FLEET_SUPERVISOR_REPORTED_BLOCKED' : boundedFailure.executionBlocker,
          ...(fleetSupervisor ? { fleetSupervisor } : {}),
          completedSteps: Object.freeze(completedSteps),
          publicReceiptSafe: true,
          secretMaterialReturned: false,
        });
      }
      const projection = safeMaintenanceProjection(sovereignCommanderCompletionEnvelope(actionCall));
      const runtimeProofRequired = ['prove-vr-atlas-runtime', 'prove-flywheel-runtime'].includes(actionId);
      const aiProofRequired = actionId === 'prove-stephanos-ai-commander';
      const browserObservationRequired = actionId === 'observe-open-stephanos-tabs';
      const browserObservationComplete = !browserObservationRequired || browserObservationCompleteForAction(projection.browserObservation);
      const runtimeProofComplete = !runtimeProofRequired
        || runtimeProofCompleteForAction(actionId, projection.runtimeProof, shape.expectedHead);
      const proofComplete = projection.ok === true
        && projection.finalVerdict === 'SOVEREIGN_COMMANDER_COMMAND_COMPLETED'
        && PROOF_HASH_PATTERN.test(projection.proofHash)
        && projection.processId === actionId
        && projection.status === 0
        && (actionId !== FLEET_SUPERVISOR_ACTION || fleetSupervisor?.ok === true)
        && runtimeProofComplete
        && browserObservationComplete
        && (!aiProofRequired || projection.aiCommanderAcceptance?.toolCalled === true)
        && (actionId !== 'reconcile-remote-commander-parity'
          || projection.capabilityParity?.canonicalOwnerGoal === '#2573');
      if (!proofComplete) {
        return fail('SOVEREIGN_COMMANDER_REMOTE_PLAN_RECEIPT_INVALID', {
          stepIndex: index,
          remoteAction: actionId,
          remotePlan: shape.command.remotePlan,
          stepCount: completedSteps.length,
          proofHashPresent: PROOF_HASH_PATTERN.test(projection.proofHash),
          processIdMatch: projection.processId === actionId,
          successfulStatus: projection.status === 0,
          runtimeProof: projection.runtimeProof,
          capabilityParityPresent: projection.capabilityParity?.canonicalOwnerGoal === '#2573',
          browserObservation: projection.browserObservation,
          completedSteps: Object.freeze(completedSteps),
          publicReceiptSafe: true,
          secretMaterialReturned: false,
        });
      }
      completedSteps.push(Object.freeze({
        stepIndex: index,
        remoteAction: actionId,
        proofHash: projection.proofHash,
        processId: projection.processId,
        status: projection.status,
        errorCode: projection.errorCode,
        runtimeProof: projection.runtimeProof,
        browserObservation: projection.browserObservation,
        aiCommanderAcceptance: projection.aiCommanderAcceptance,
        ...(fleetSupervisor ? { fleetSupervisor } : {}),
      }));
    }

    const planProofHash = createHash('sha256').update(JSON.stringify({
      requestId: text(shape.command.requestId),
      sourceHead: shape.expectedHead,
      remotePlan: shape.command.remotePlan,
      completedSteps: completedSteps.map((step) => ({
        stepIndex: step.stepIndex,
        remoteAction: step.remoteAction,
        proofHash: step.proofHash,
        processId: step.processId,
        status: step.status,
      })),
    })).digest('hex');
    const planResult = Object.freeze({
      ok: true,
      finalVerdict: 'SOVEREIGN_COMMANDER_REMOTE_PLAN_COMPLETE',
      remotePlan: shape.command.remotePlan,
      stepCount: completedSteps.length,
      completedSteps: Object.freeze(completedSteps),
      planProofHash,
      sourceHead: shape.expectedHead,
      vendorMeterRequired: false,
      externalSaasRelayRequired: false,
      arbitraryShellAllowed: false,
      mergeAuthority: false,
      pcRestartAuthority: false,
      publicReceiptSafe: true,
      secretMaterialReturned: false,
    });
    return Object.freeze({
      ...planResult,
      verdict: 'COMMAND_EXECUTION_COMPLETE',
      operation: SOVEREIGN_COMMANDER_REMOTE_OPERATION,
      requestId: text(shape.command.requestId),
      result: planResult,
    });
  }

  const isReviewerPreflight = shape.command.remoteAction === 'reviewer-install-preflight';
  const isReader = shape.command.remoteAction === 'install-openclaw-history-reader';
  const isChatRecovery = shape.command.remoteAction === 'repair-openclaw-chat-tunnel';
  const unknownChatRecovery = () => fail('CHAT_TUNNEL_RECOVERY_UNPROVEN', {
    remoteAction: shape.command.remoteAction, finalVerdict: 'CHAT_TUNNEL_PROOF_UNAVAILABLE',
    retryAllowed: false, publicReceiptSafe: true, secretMaterialReturned: false,
  });
  const readerRequest = isReader ? createHash('sha256').update(JSON.stringify([
    shape.command.requestId, sessionId, shape.expectedHead, shape.command.remoteAction,
  ])).digest('hex') : '';
  const unknownReader = () => fail('READER_INSTALL_UNKNOWN_NO_REPLAY', {
    remoteAction: shape.command.remoteAction, publicReceiptSafe:true, retryAllowed:false });
  // The existing GET_CONFIG call is the authenticated anchor for this
  // handler. A contradictory config response is unproved *before* sending.
  if (isReader && !readerConfigOwnerV1(configCall,sessionId)) return unknownReader();
  if (isReviewerPreflight && !reviewerConfigOwnerV1(configCall, sessionId)) return unknownReviewerPreflightV1(shape);
  if (isChatRecovery && !readerConfigOwnerV1(configCall,sessionId)) return unknownChatRecovery();
  let actionCall;
  try {
    actionCall = await callMcp({
    jsonrpc: '2.0',
    id: 4,
    method: 'tools/call',
    params: {
      name: archiveActionRequested
        ? 'starfield_vr_telemetry_archive' : 'maintenance_action',
      arguments: archiveActionRequested
        ? { offset: shape.command.telemetryOffset, limit: shape.command.telemetryLimit }
        : shape.command.remoteAction === 'preservation-converge-pr-branch'
        ? {
          actionId: shape.command.remoteAction,
          targetPrNumber: shape.command.targetPrNumber,
          targetBranch: shape.command.targetBranch,
          targetHead: shape.command.targetHead,
          expectedMain: shape.expectedHead,
        }
        : shape.command.remoteAction === 'publish-controller-activity'
          ? {
            actionId: shape.command.remoteAction,
            controllerActivityPayloadBase64: Buffer.from(
              JSON.stringify(shape.command.controllerActivity),
              'utf8',
            ).toString('base64url'),
          }
          : shape.command.remoteAction === 'sovereign-windows-reviewer-calibration'
            ? { actionId: shape.command.remoteAction, reviewIdentity: shape.command.reviewIdentity }
            : isReader ? {actionId:shape.command.remoteAction, expectedMain:shape.expectedHead, readerRequest}
            : ['reviewer-install-preflight', 'repair-openclaw-chat-tunnel'].includes(shape.command.remoteAction)
              ? { actionId: shape.command.remoteAction, expectedMain: shape.expectedHead }
            : shape.command.remoteAction === SPATIAL_PREPARE_ACTION
              ? { actionId: SPATIAL_PREPARE_ACTION, expectedMain: shape.expectedHead }
            : { actionId: shape.command.remoteAction },
    },
    }, sessionId);
  } catch (error) {
    if (isReader) return unknownReader();
    if (isReviewerPreflight) return unknownReviewerPreflightV1(shape);
    if (isChatRecovery) return unknownChatRecovery();
    throw error;
  }
  if (isReader) return projectReaderInstallV1(actionCall,shape,readerRequest,configCall,sessionId);
  if (isReviewerPreflight) return projectReviewerPreflightV1(actionCall, shape, configCall, sessionId, repositoryRoot);
  if (isChatRecovery && (!actionCall?.ok || Object.hasOwn(actionCall.body ?? {}, 'error'))) return unknownChatRecovery();
  if (!actionCall.ok) {
    return fail('SOVEREIGN_COMMANDER_REMOTE_MAINTENANCE_FAILED', { status: actionCall.status });
  }
  if (shape.command.remoteAction === 'repair-openclaw-chat-tunnel') {
    const envelope = findMaintenanceExecutionEnvelope(actionCall.body?.result?.structuredContent);
    const execution = envelope?.structuredContent;
    const remoteAction = shape.command.remoteAction;
    const marker = typeof execution?.stdout === 'string' ? execution.stdout.trim() : '';
    const failure = /^OPENCLAW_CHAT_TUNNEL_V1=(OWNER_OR_ALIAS_UNPROVEN|PROCESS_VISIBILITY_UNPROVEN|EXISTING_PROCESS_HELD|CUSTODY_BUSY|OUTCOME_UNKNOWN_NO_REPLAY|RECOVERY_UNVERIFIED|PROFILE_UNVERIFIED|PATH_UNVERIFIED|HOST_VERSION_UNVERIFIED|HOST_CHECK_FAILED|SOURCE_CHANGED)$/.exec(marker);
    const failureCodes = ['OWNER_OR_ALIAS_UNPROVEN', 'PROCESS_VISIBILITY_UNPROVEN',
      'EXISTING_PROCESS_HELD', 'CUSTODY_BUSY', 'OUTCOME_UNKNOWN_NO_REPLAY',
      'RECOVERY_UNVERIFIED', 'PROFILE_UNVERIFIED', 'PATH_UNVERIFIED',
      'HOST_VERSION_UNVERIFIED', 'HOST_CHECK_FAILED', 'SOURCE_CHANGED'];
    // A fixed-process failure has no success proofHash. Its bounded refusal
    // is evidence only inside the authenticated response to this same call.
    // The owner preserves the original envelope when custody remains held.
    const conclusivePreflight = failure && [28, 29, 30, 32].includes(execution.status);
    const custodyHeld = failure && envelope?.finalVerdict === 'SOVEREIGN_COMMANDER_EXECUTION_BLOCKED'
      && envelope.blocker === SOVEREIGN_MAINTENANCE_CUSTODY_BLOCKER;
    const command = envelope?.command;
    // HTTP session and handler session are DIFFERENT UUIDs. Anchor the
    // handler identity in the already-required successful get_config call
    // on the same authenticated transport before accepting a refusal.
    const configEnvelope = sovereignCommanderCompletionEnvelope(configCall);
    const configCommand = configEnvelope.command;
    const uuid4 = '[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
    const internalMission = typeof configCommand?.missionId === 'string'
      ? new RegExp('^mcp-session-(' + uuid4 + ')$', 'i').exec(configCommand.missionId) : null;
    const commandPrefix = internalMission ? 'mcp-' + internalMission[1] + '-' : '';
    const internalCommandId = value => Boolean(commandPrefix && typeof value === 'string'
      && value.startsWith(commandPrefix) && new RegExp('^' + uuid4 + '$', 'i').test(value.slice(commandPrefix.length)));
    const configOwnerBound = configCall.sessionId === sessionId && configCall.body?.jsonrpc === '2.0'
      && configCall.body.id === 3 && configCall.body.result?.isError === false
      && configEnvelope.schemaVersion === 'stephanos.sovereign-commander.v1'
      && !Object.hasOwn(configEnvelope, 'blocker')
      && configEnvelope.receiptRequired === true && configEnvelope.vendorMeterRequired === false
      && configEnvelope.externalSaasRelayRequired === false
      && configCommand?.schemaVersion === configEnvelope.schemaVersion
      && configCommand.operation === 'GET_CONFIG' && configCommand.dispatchAllowed === true
      && configCommand.plan?.kind === 'config' && internalCommandId(configCommand.commandId)
      && configEnvelope.proofHash === createHash('sha256').update(JSON.stringify({
        commandId: configCommand.commandId, missionId: configCommand.missionId,
        operation: configCommand.operation, plan: configCommand.plan,
        contentText: configEnvelope.contentText, structuredContent: configEnvelope.structuredContent,
      })).digest('hex');
    const actionOwnerBound = actionCall.sessionId === sessionId && actionCall.body?.jsonrpc === '2.0'
      && actionCall.body.id === 4
      && envelope?.schemaVersion === 'stephanos.sovereign-commander.v1'
      && command?.schemaVersion === envelope.schemaVersion
      && command.operation === 'MAINTENANCE_ACTION' && command.dispatchAllowed === true
      && configOwnerBound && command.missionId === configCommand.missionId
      && internalCommandId(command.commandId) && command.commandId !== configCommand.commandId
      && command.plan?.kind === 'fixed-process' && command.plan.processId === remoteAction
      && command.plan.expectedMain === shape.expectedHead;
    // This fixed child returns exactly six execution fields. Its success and
    // failure contentText are both the same bounded projection of raw output.
    const exactExecution = execution && typeof execution === 'object' && !Array.isArray(execution)
      && Reflect.ownKeys(execution).length === 6
      && ['ok', 'status', 'signal', 'errorCode', 'stdout', 'stderr'].every(key => Object.hasOwn(execution, key))
      && execution.signal === '' && execution.errorCode === ''
      && typeof execution.stdout === 'string' && execution.stdout.length <= 16 * 1024
      && execution.stderr === ''
      && envelope.contentText === [execution.stdout, execution.stderr].filter(Boolean).join('\n').slice(0, 16 * 1024);
    const failureBound = failure && actionOwnerBound && exactExecution
      && actionCall.body.result?.isError === true
      && envelope.ok === false && execution.ok === false
      && !Object.hasOwn(envelope, 'proofHash')
      && execution.status === 22 + failureCodes.indexOf(failure[1])
      && (conclusivePreflight
        ? envelope.finalVerdict === 'SOVEREIGN_COMMANDER_EXECUTION_FAILED'
          && envelope.blocker === 'fixed-process-exit-' + execution.status
        : custodyHeld);
    // Inactive source cannot produce local readiness. Even an otherwise
    // exact authenticated historical positive is not current release proof.
    // Never replay or infer a successful/settled native outcome from it.
    return fail('CHAT_TUNNEL_RECOVERY_UNPROVEN', { remoteAction,
      finalVerdict: failureBound ? 'CHAT_TUNNEL_' + failure[1] : 'CHAT_TUNNEL_PROOF_UNAVAILABLE',
      retryAllowed: false, ...(failureBound && custodyHeld ? { maintenanceCustodyHeld: true } : {}),
      publicReceiptSafe: true, secretMaterialReturned: false });
  }
  if (shape.command.remoteAction === SPATIAL_PREPARE_ACTION) {
    const raw = actionCall.body?.result?.structuredContent;
    const envelope = findMaintenanceExecutionEnvelope(raw);
    const execution = envelope?.structuredContent;
    const receipt = parseSpatialPreparationOutputV1(execution?.stdout, shape.expectedHead);
    const proofHash = envelope?.proofHash;
    const qualified = receipt && envelope?.command?.plan?.processId === SPATIAL_PREPARE_ACTION
      && typeof envelope.ok === 'boolean' && envelope.ok === receipt.ok
      && typeof proofHash === 'string' && PROOF_HASH_PATTERN.test(proofHash)
      && Number.isInteger(execution?.status) && execution.status === (receipt.ok ? 0 : 2)
      && !execution.signal && !execution.errorCode
      && (receipt.ok ? envelope.finalVerdict === 'SOVEREIGN_COMMANDER_COMMAND_COMPLETED'
        : ['SOVEREIGN_COMMANDER_EXECUTION_BLOCKED', 'SOVEREIGN_COMMANDER_EXECUTION_FAILED'].includes(envelope.finalVerdict));
    if (!qualified) {
      const admittedFailures = new Set(['FIXED_RUNTIME_PROFILE_NOT_QUALIFIED',
        'FIXED_RUNTIME_CURRENT_INSTALLATION_MISSING', 'FIXED_RUNTIME_PROFILE_NOT_COMPILED',
        'FIXED_RUNTIME_QUALIFICATION_UNPROVEN', 'FIXED_RUNTIME_EXPECTED_MAIN_MISMATCH',
        'SOVEREIGN_MAINTENANCE_OWNER_BUSY', 'SOVEREIGN_MAINTENANCE_OWNER_UNAVAILABLE',
        SOVEREIGN_MAINTENANCE_CUSTODY_BLOCKER]);
      let current = raw, observedBlocker = '';
      for (let depth = 0; depth < 5 && current && typeof current === 'object'; depth += 1) {
        if (admittedFailures.has(current.blocker)) { observedBlocker = current.blocker; break; }
        current = current.structuredContent;
      }
      return fail('SOVEREIGN_COMMANDER_REMOTE_SPATIAL_PREPARATION_UNPROVEN', {
        remoteAction: SPATIAL_PREPARE_ACTION,
        executionBlocker: observedBlocker || 'SPATIAL_PREPARE_RECEIPT_INVALID',
        publicReceiptSafe: true, secretMaterialReturned: false,
      });
    }
    const result = Object.freeze({ ok: receipt.ok,
      finalVerdict: receipt.ok ? 'SPATIAL_WORKSPACE_READY_FOR_OPERATOR_LAUNCH' : 'SPATIAL_WORKSPACE_PREPARATION_BLOCKED',
      remoteAction: SPATIAL_PREPARE_ACTION, sourceHead: shape.expectedHead,
      processId: SPATIAL_PREPARE_ACTION, status: execution.status, proofHash,
      blocker: receipt.blocker, executionBlocker: receipt.blocker, spatialPreparation: receipt,
      vendorMeterRequired: false, arbitraryShellAllowed: false, mergeAuthority: false,
      pcRestartAuthority: false, publicReceiptSafe: true, secretMaterialReturned: false });
    return Object.freeze({ ...result,
      verdict: receipt.ok ? 'COMMAND_EXECUTION_COMPLETE' : 'COMMAND_EXECUTION_BLOCKED',
      operation: SOVEREIGN_COMMANDER_REMOTE_OPERATION, requestId: text(shape.command.requestId), result });
  }
  const fleetMaintenanceFailure = safeFleetMaintenanceFailureProjection(
    actionCall.body?.result?.structuredContent, shape.command.remoteAction);
  if (fleetMaintenanceFailure) {
    return fail('SOVEREIGN_COMMANDER_REMOTE_MAINTENANCE_FAILED', {
      remoteAction: shape.command.remoteAction, ...fleetMaintenanceFailure,
      publicReceiptSafe: true, secretMaterialReturned: false,
    });
  }
  const dedicatedBoundedFailureAction = ['vr-virtual-airlink-acceptance', 'starfield-vr-resource-preflight',
    'rescue-island-readonly-boundary', 'starfield-vr-telemetry-archive']
    .includes(shape.command.remoteAction);
  const boundedFailure = (dedicatedBoundedFailureAction
    || shape.command.remoteAction === 'sovereign-windows-reviewer-calibration')
    ? null
    : safeMaintenanceFailureProjection(actionCall.body?.result?.structuredContent, shape.command.remoteAction);
  const fleetSupervisor = shape.command.remoteAction === FLEET_SUPERVISOR_ACTION
    ? safeFleetSupervisorExecutionProjection(actionCall.body?.result?.structuredContent) : null;
  if (shape.command.remoteAction === FLEET_SUPERVISOR_ACTION && !fleetSupervisor) {
    return fail('SOVEREIGN_COMMANDER_REMOTE_FLEET_RECEIPT_INVALID', {
      remoteAction: shape.command.remoteAction,
      executionBlocker: 'FLEET_SUPERVISOR_TERMINAL_RECEIPT_INVALID',
      publicReceiptSafe: true, secretMaterialReturned: false,
    });
  }
  if (boundedFailure) {
    return fail('SOVEREIGN_COMMANDER_REMOTE_MAINTENANCE_FAILED', {
      remoteAction: shape.command.remoteAction,
      status: boundedFailure.status,
      processId: boundedFailure.processId,
      errorCode: boundedFailure.errorCode,
      executionBlocker: fleetSupervisor ? 'FLEET_SUPERVISOR_REPORTED_BLOCKED' : boundedFailure.executionBlocker,
      ...(fleetSupervisor ? { fleetSupervisor } : {}),
      publicReceiptSafe: true,
      secretMaterialReturned: false,
    });
  }
  const rawMaintenance = (dedicatedBoundedFailureAction
    || shape.command.remoteAction === 'sovereign-windows-reviewer-calibration')
    ? (actionCall.body?.result?.structuredContent || {})
    : sovereignCommanderCompletionEnvelope(actionCall);
  const projection = safeMaintenanceProjection(rawMaintenance);
  if (shape.command.remoteAction === 'sovereign-windows-reviewer-calibration') {
    const calibration = parseWindowsCalibrationRemoteV1(
      findMaintenanceExecutionEnvelope(rawMaintenance), shape.expectedHead,
      shape.command.reviewIdentity.baseSha);
    if (!calibration) {
      // The calibration may fail before it can emit a typed, signed-source
      // candidate/HOLD projection. Keep receipt admission fail-closed while
      // exposing only the pre-existing strict token-filtered native failure.
      // Never echo native stdout, stderr, command arguments, identities or paths.
      const nativeFailure = safeMaintenanceFailureProjection(
        rawMaintenance, shape.command.remoteAction);
      return fail('SOVEREIGN_WINDOWS_CALIBRATION_RECEIPT_INVALID', {
        remoteAction: shape.command.remoteAction,
        ...(nativeFailure ? {
          // The canonical public mailbox reads operationResult.status.
          // Missing native exit status remains absent, never coerced to zero.
          ...(Number.isInteger(nativeFailure.status)
            ? { status: nativeFailure.status } : {}),
          errorCode: nativeFailure.errorCode,
          executionBlocker: nativeFailure.executionBlocker,
        } : {}),
        publicReceiptSafe: true, secretMaterialReturned: false,
      });
    }
    // DONE means candidate exam completed, not that a specialist was admitted.
    if (calibration.status !== 'WINDOWS_CALIBRATION_CANDIDATE_PASSED_UNATTESTED') {
      return fail('SOVEREIGN_WINDOWS_CALIBRATION_HELD', {
        remoteAction: shape.command.remoteAction, calibration,
        publicReceiptSafe: true, secretMaterialReturned: false,
      });
    }
    const result = Object.freeze({
      ok: true, finalVerdict: 'SOVEREIGN_WINDOWS_CALIBRATION_CANDIDATE_OBSERVED',
      remoteAction: shape.command.remoteAction, sourceHead: shape.expectedHead,
      proofHash: projection.proofHash, calibration,
      qualifiedWindowsSpecialist: false, mergeAuthority: false, leaseReleaseAuthority: false,
      vendorMeterRequired: false, publicReceiptSafe: true, secretMaterialReturned: false,
    });
    return Object.freeze({ ...result, verdict: 'COMMAND_EXECUTION_COMPLETE',
      operation: SOVEREIGN_COMMANDER_REMOTE_OPERATION,
      requestId: text(shape.command.requestId), result });
  }

  const coreDaemonStatus = shape.command.remoteAction === 'status-stephanos-core-daemon'
    ? safeCoreDaemonStatusProjection(rawMaintenance)
    : null;

  if (shape.command.remoteAction === 'publish-controller-activity') {
    const publication = projection.controllerActivityPublication;
    const requested = shape.command.controllerActivity;
    const requestedMaterialLaneCount = Array.isArray(requested?.materialLanes) ? requested.materialLanes.length : 0;
    const requestedMaterialActionsSucceeded = requested?.materialActionsSucceeded ?? 0;
    // A material completion needs evidence that THIS run's proof was written.
    // A canonical status ID cannot substitute for missing or foreign proof.
    const materialProofRequired = requestedMaterialActionsSucceeded > 0 || requestedMaterialLaneCount > 0;
    const proofRunFragment = (requested?.runId || '').replace(/^-+|-+$/g, '') || 'unknown';
    const requestedProofId = 'controller-' + requested?.controllerId?.slice(0, 12) + '-run-' + proofRunFragment;
    const publicationProofBound = materialProofRequired
      ? publication?.proofWritten === true && publication?.proofId === requestedProofId
      : publication?.proofWritten === false && publication?.proofId === '';
    const publicationProofComplete = projection.ok === true
      && projection.finalVerdict === 'SOVEREIGN_COMMANDER_COMMAND_COMPLETED'
      && PROOF_HASH_PATTERN.test(projection.proofHash)
      && projection.processId === shape.command.remoteAction
      && projection.status === 0
      && publication?.ok === true
      && publication?.statusWritten === true
      && publication?.statusId === `controller-${requested?.controllerId}-activity`
      && publicationProofBound
      && publication?.controllerId === requested?.controllerId
      && publication?.runId === requested?.runId
      && publication?.executionState === requested?.executionState
      && publication?.materialLaneCount === requestedMaterialLaneCount
      && publication?.materialActionsSucceeded === requestedMaterialActionsSucceeded;
    if (!publicationProofComplete) {
      return fail('SOVEREIGN_COMMANDER_REMOTE_CONTROLLER_ACTIVITY_RECEIPT_INVALID', {
        remoteAction: shape.command.remoteAction,
        proofHashPresent: PROOF_HASH_PATTERN.test(projection.proofHash),
        processIdMatch: projection.processId === shape.command.remoteAction,
        successfulStatus: projection.status === 0,
        publicationPresent: Boolean(publication),
        statusWritten: publication?.statusWritten === true,
        controllerIdMatch: publication?.controllerId === requested?.controllerId,
        runIdMatch: publication?.runId === requested?.runId,
        publicReceiptSafe: true,
        secretMaterialReturned: false,
      });
    }
    const controllerActivityResult = Object.freeze({
      ok: true,
      finalVerdict: 'SOVEREIGN_COMMANDER_REMOTE_CONTROLLER_ACTIVITY_PUBLICATION_COMPLETE',
      remoteAction: shape.command.remoteAction,
      sourceHead: shape.expectedHead,
      proofHash: projection.proofHash,
      controllerActivityPublication: publication,
      vendorMeterRequired: false,
      externalSaasRelayRequired: false,
      arbitraryShellAllowed: false,
      mergeAuthority: false,
      pcRestartAuthority: false,
      publicReceiptSafe: true,
      secretMaterialReturned: false,
    });
    return Object.freeze({
      ...controllerActivityResult,
      verdict: 'COMMAND_EXECUTION_COMPLETE',
      operation: SOVEREIGN_COMMANDER_REMOTE_OPERATION,
      requestId: text(shape.command.requestId),
      result: controllerActivityResult,
    });
  }

  if (shape.command.remoteAction === 'status-stephanos-core-daemon') {
    const coreHealthy = coreDaemonStatus?.available === true
      && coreDaemonStatus?.ok === true
      && coreDaemonStatus?.daemonHealthy === true
      // A fresh heartbeat without exclusive lock/loaded rescue proof is not
      // evidence of a healthy Core writer. Missing fields fail closed.
      && coreDaemonStatus?.singleWriterProven === true
      && coreDaemonStatus?.writerProcessObserved === true
      && coreDaemonStatus?.lockOwnerMatchesWriter === true
      && coreDaemonStatus?.rescueGenerationPresent === true
      && Number.isSafeInteger(coreDaemonStatus?.rescueAttemptCount)
      && coreDaemonStatus.rescueAttemptCount >= 0
      && (coreDaemonStatus?.heartbeatFresh === true || coreDaemonStatus?.busyGraceActive === true)
      && coreDaemonStatus.sourceHead === shape.expectedHead
      && coreDaemonStatus.readiness !== 'RELOAD_REQUIRED';
    if (!coreHealthy) {
      return coreDaemonStatusExecutionEnvelope({
        shape, observedBranch, observedHead,
        result: fail('SOVEREIGN_COMMANDER_REMOTE_CORE_DAEMON_NOT_READY', {
          remoteAction: shape.command.remoteAction,
          sourceHead: shape.expectedHead,
          coreDaemonStatus,
          publicReceiptSafe: true,
          secretMaterialReturned: false,
        }),
      });
    }
  }

  if (shape.command.remoteAction === 'preservation-converge-pr-branch') {
    const preservationConvergence = safePreservationConvergenceProjection(rawMaintenance, shape.command);
    if (!preservationConvergence) {
      return fail('SOVEREIGN_COMMANDER_REMOTE_PRESERVATION_CONVERGENCE_RECEIPT_INVALID', {
        remoteAction: shape.command.remoteAction,
        targetPrNumber: shape.command.targetPrNumber,
        publicReceiptSafe: true,
        secretMaterialReturned: false,
      });
    }
    const convergenceResult = Object.freeze({
      ok: true,
      finalVerdict: 'SOVEREIGN_COMMANDER_REMOTE_PRESERVATION_CONVERGENCE_COMPLETE',
      remoteAction: shape.command.remoteAction,
      sourceHead: shape.expectedHead,
      proofHash: preservationConvergence.proofHash,
      preservationConvergence,
      vendorMeterRequired: false,
      externalSaasRelayRequired: false,
      arbitraryShellAllowed: false,
      mergeAuthority: false,
      pcRestartAuthority: false,
      publicReceiptSafe: true,
      secretMaterialReturned: false,
    });
    return Object.freeze({
      ...convergenceResult,
      verdict: 'COMMAND_EXECUTION_COMPLETE',
      operation: SOVEREIGN_COMMANDER_REMOTE_OPERATION,
      requestId: text(shape.command.requestId),
      result: convergenceResult,
    });
  }



  if (shape.command.remoteAction === 'rescue-island-readonly-boundary') {
    // Do not treat a generic successful maintenance call as an OS-scope proof.
    // The fixed native child must publish its own one-line, closed-world result.
    const nativeEnvelope = findMaintenanceExecutionEnvelope(rawMaintenance);
    const failedEnvelope = findFailedMaintenanceExecutionEnvelope(rawMaintenance);
    const candidate = Object.keys(nativeEnvelope).length > 0 ? nativeEnvelope : failedEnvelope;
    const nativeProcessId = text(candidate?.command?.plan?.processId);
    const nativeStatus = candidate?.structuredContent?.status;
    const nativeStdout = candidate?.structuredContent?.stdout;
    const held = parseRescueIslandBoundaryHeldStdoutV1(nativeStdout, nativeProcessId);
    if (held && nativeProcessId === shape.command.remoteAction
        && nativeStatus === 1
        && candidate?.ok === false
        && candidate?.finalVerdict === 'SOVEREIGN_COMMANDER_EXECUTION_FAILED') {
      return fail('SOVEREIGN_COMMANDER_REMOTE_ISLAND_SCOPE_HELD', {
        remoteAction: shape.command.remoteAction,
        executionBlocker: held.blocker,
        rescueIslandBoundary: held,
        publicReceiptSafe: true,
        secretMaterialReturned: false,
      });
    }
    const readback = parseRescueIslandBoundaryStdoutV1(
      nativeStdout, nativeProcessId,
    );
    if (projection.ok !== true
      || projection.finalVerdict !== 'SOVEREIGN_COMMANDER_COMMAND_COMPLETED'
      || !PROOF_HASH_PATTERN.test(projection.proofHash)
      || projection.processId !== shape.command.remoteAction
      || projection.status !== 0
      || !readback) {
      return fail('SOVEREIGN_COMMANDER_REMOTE_ISLAND_SCOPE_RECEIPT_INVALID', {
        remoteAction: shape.command.remoteAction,
        executionBlocker: diagnoseRescueIslandNativeReceiptInvalidV1({
          envelope: candidate,
          expectedAction: shape.command.remoteAction,
          projection, positive: readback, negative: held,
          rawMaintenance,
          mcpError: actionCall.body?.result?.isError === true,
        }),
        publicReceiptSafe: true,
        secretMaterialReturned: false,
      });
    }
    const result = Object.freeze({
      ok: true,
      finalVerdict: 'SOVEREIGN_COMMANDER_REMOTE_ISLAND_SCOPE_OBSERVED',
      remoteAction: shape.command.remoteAction,
      sourceHead: shape.expectedHead,
      proofHash: projection.proofHash,
      rescueIslandBoundary: readback,
      arbitraryShellAllowed: false,
      sourceMutationAllowed: false,
      originalSourceLeaseReleaseAllowed: false,
      mergeAuthority: false,
      publicReceiptSafe: true,
      secretMaterialReturned: false,
    });
    return Object.freeze({
      ...result,
      verdict: 'COMMAND_EXECUTION_COMPLETE',
      operation: SOVEREIGN_COMMANDER_REMOTE_OPERATION,
      requestId: text(shape.command.requestId),
      result,
    });
  }

  if (shape.command.remoteAction === 'cpu-pressure-snapshot') {
    const cpuPressure = safeCpuPressureSnapshotProjection(rawMaintenance, projection.processId);
    if (projection.ok !== true
      || projection.finalVerdict !== 'SOVEREIGN_COMMANDER_COMMAND_COMPLETED'
      || !PROOF_HASH_PATTERN.test(projection.proofHash)
      || projection.processId !== shape.command.remoteAction
      || projection.status !== 0
      || !cpuPressure) {
      return fail('SOVEREIGN_COMMANDER_REMOTE_CPU_SNAPSHOT_RECEIPT_INVALID', {
        remoteAction: shape.command.remoteAction,
        proofHashPresent: PROOF_HASH_PATTERN.test(projection.proofHash),
        processIdMatch: projection.processId === shape.command.remoteAction,
        successfulStatus: projection.status === 0,
        publicReceiptSafe: true,
        secretMaterialReturned: false,
      });
    }
    const result = Object.freeze({
      ok: true,
      finalVerdict: 'SOVEREIGN_COMMANDER_REMOTE_CPU_SNAPSHOT_COMPLETE',
      remoteAction: shape.command.remoteAction,
      sourceHead: shape.expectedHead,
      proofHash: projection.proofHash,
      cpuPressure,
      vendorMeterRequired: false,
      externalSaasRelayRequired: false,
      arbitraryShellAllowed: false,
      mergeAuthority: false,
      pcRestartAuthority: false,
      publicReceiptSafe: true,
      secretMaterialReturned: false,
    });
    return Object.freeze({
      ...result,
      verdict: 'COMMAND_EXECUTION_COMPLETE',
      operation: SOVEREIGN_COMMANDER_REMOTE_OPERATION,
      requestId: text(shape.command.requestId),
      result,
    });
  }

  if (shape.command.remoteAction === 'visibility-snapshot') {
    const visibilitySnapshot = safeVisibilitySnapshotProjection(rawMaintenance, projection.processId);
    const visibilityProofComplete = projection.ok === true
      && projection.finalVerdict === 'SOVEREIGN_COMMANDER_COMMAND_COMPLETED'
      && PROOF_HASH_PATTERN.test(projection.proofHash)
      && projection.processId === shape.command.remoteAction
      && projection.status === 0
      && visibilitySnapshot
      && visibilitySnapshot.readOnly === true
      && visibilitySnapshot.sourceMutationAllowed === false
      && visibilitySnapshot.arbitraryShellAllowed === false
      && visibilitySnapshot.arbitraryProcessInspectionAllowed === false
      && visibilitySnapshot.rawLogsReturned === false
      && visibilitySnapshot.rawPathsReturned === false
      && visibilitySnapshot.secretMaterialIncluded === false
      && visibilitySnapshot.mergeAuthority === false
      && visibilitySnapshot.pcRestartAuthority === false
      && visibilitySnapshot.remoteCommanderRequired === false
      && visibilitySnapshot.unknownMeansGreen === false;
    if (!visibilityProofComplete) {
      return fail('SOVEREIGN_COMMANDER_REMOTE_VISIBILITY_SNAPSHOT_RECEIPT_INVALID', {
        remoteAction: shape.command.remoteAction,
        proofHashPresent: PROOF_HASH_PATTERN.test(projection.proofHash),
        processIdMatch: projection.processId === shape.command.remoteAction,
        successfulStatus: projection.status === 0,
        publicReceiptSafe: true,
        secretMaterialReturned: false,
      });
    }
    const visibilityResult = Object.freeze({
      ok: true,
      finalVerdict: 'SOVEREIGN_COMMANDER_REMOTE_VISIBILITY_SNAPSHOT_COMPLETE',
      remoteAction: shape.command.remoteAction,
      sourceHead: shape.expectedHead,
      proofHash: projection.proofHash,
      visibilitySnapshot,
      vendorMeterRequired: false,
      externalSaasRelayRequired: false,
      arbitraryShellAllowed: false,
      mergeAuthority: false,
      pcRestartAuthority: false,
      publicReceiptSafe: true,
      secretMaterialReturned: false,
    });
    return Object.freeze({
      ...visibilityResult,
      verdict: 'COMMAND_EXECUTION_COMPLETE',
      operation: SOVEREIGN_COMMANDER_REMOTE_OPERATION,
      requestId: text(shape.command.requestId),
      result: visibilityResult,
    });
  }

  if (shape.command.remoteAction === 'diagnose-ignition') {
    const ignitionDiagnosis = safeIgnitionDiagnosisProjection(rawMaintenance, projection.processId);
    const diagnosisProofComplete = projection.ok === true
      && projection.finalVerdict === 'SOVEREIGN_COMMANDER_COMMAND_COMPLETED'
      && PROOF_HASH_PATTERN.test(projection.proofHash)
      && projection.processId === shape.command.remoteAction
      && projection.status === 0
      && ignitionDiagnosis
      && ignitionDiagnosis.readOnly === true
      && ignitionDiagnosis.sourceMutationAllowed === false
      && ignitionDiagnosis.arbitraryShellAllowed === false
      && ignitionDiagnosis.rawLogsReturned === false
      && ignitionDiagnosis.rawPathsReturned === false
      && ignitionDiagnosis.secretMaterialIncluded === false
      && ignitionDiagnosis.mergeAuthority === false
      && ignitionDiagnosis.pcRestartAllowed === false;
    if (!diagnosisProofComplete) {
      return fail('SOVEREIGN_COMMANDER_REMOTE_IGNITION_DIAGNOSIS_RECEIPT_INVALID', {
        remoteAction: shape.command.remoteAction,
        proofHashPresent: PROOF_HASH_PATTERN.test(projection.proofHash),
        processIdMatch: projection.processId === shape.command.remoteAction,
        successfulStatus: projection.status === 0,
        publicReceiptSafe: true,
        secretMaterialReturned: false,
      });
    }
    const result = Object.freeze({
      ok: true,
      finalVerdict: 'SOVEREIGN_COMMANDER_REMOTE_IGNITION_DIAGNOSIS_COMPLETE',
      remoteAction: shape.command.remoteAction,
      sourceHead: shape.expectedHead,
      proofHash: projection.proofHash,
      ignitionDiagnosis,
      vendorMeterRequired: false,
      externalSaasRelayRequired: false,
      arbitraryShellAllowed: false,
      sourceMutationAllowed: false,
      mergeAuthority: false,
      pcRestartAuthority: false,
      publicReceiptSafe: true,
      secretMaterialReturned: false,
    });
    return Object.freeze({
      ...result,
      verdict: 'COMMAND_EXECUTION_COMPLETE',
      operation: SOVEREIGN_COMMANDER_REMOTE_OPERATION,
      requestId: text(shape.command.requestId),
      result,
    });
  }

  if (shape.command.remoteAction === 'battle-bridge-observe') {
    const observation = safeBattleBridgeObservationProjection(rawMaintenance, projection.processId);
    const observationProofComplete = projection.ok === true
      && projection.finalVerdict === 'SOVEREIGN_COMMANDER_COMMAND_COMPLETED'
      && PROOF_HASH_PATTERN.test(projection.proofHash)
      && projection.processId === shape.command.remoteAction
      && projection.status === 0
      && observation
      && observation.readOnly === true
      && observation.arbitraryShellAllowed === false
      && observation.secretMaterialIncluded === false;
    if (!observationProofComplete) {
      return fail('SOVEREIGN_COMMANDER_REMOTE_OBSERVATION_RECEIPT_INVALID', {
        remoteAction: shape.command.remoteAction,
        proofHashPresent: PROOF_HASH_PATTERN.test(projection.proofHash),
        processIdMatch: projection.processId === shape.command.remoteAction,
        successfulStatus: projection.status === 0,
        publicReceiptSafe: true,
        secretMaterialReturned: false,
      });
    }
    const observationResult = Object.freeze({
      ok: true,
      finalVerdict: 'SOVEREIGN_COMMANDER_REMOTE_BATTLE_BRIDGE_OBSERVATION_COMPLETE',
      remoteAction: shape.command.remoteAction,
      sourceHead: shape.expectedHead,
      proofHash: projection.proofHash,
      observation,
      vendorMeterRequired: false,
      externalSaasRelayRequired: false,
      arbitraryShellAllowed: false,
      mergeAuthority: false,
      pcRestartAuthority: false,
      publicReceiptSafe: true,
      secretMaterialReturned: false,
    });
    return Object.freeze({
      ...observationResult,
      verdict: 'COMMAND_EXECUTION_COMPLETE',
      operation: SOVEREIGN_COMMANDER_REMOTE_OPERATION,
      requestId: text(shape.command.requestId),
      result: observationResult,
    });
  }

  if (shape.command.remoteAction === 'meter-status') {
    const meterStatus = safeMeterStatusProjection(rawMaintenance, projection.processId);
    const meterProofComplete = projection.ok === true
      && projection.finalVerdict === 'SOVEREIGN_COMMANDER_COMMAND_COMPLETED'
      && PROOF_HASH_PATTERN.test(projection.proofHash)
      && projection.processId === shape.command.remoteAction
      && projection.status === 0
      && meterStatus
      && meterStatus.readOnly === true
      && meterStatus.arbitraryShellAllowed === false
      && meterStatus.secretMaterialIncluded === false
      && meterStatus.unknownMeansGreen === false;
    if (!meterProofComplete) {
      return fail('SOVEREIGN_COMMANDER_REMOTE_METER_STATUS_RECEIPT_INVALID', {
        remoteAction: shape.command.remoteAction,
        proofHashPresent: PROOF_HASH_PATTERN.test(projection.proofHash),
        processIdMatch: projection.processId === shape.command.remoteAction,
        successfulStatus: projection.status === 0,
        publicReceiptSafe: true,
        secretMaterialReturned: false,
      });
    }
    const meterResult = Object.freeze({
      ok: true,
      finalVerdict: 'SOVEREIGN_COMMANDER_REMOTE_METER_STATUS_COMPLETE',
      remoteAction: shape.command.remoteAction,
      sourceHead: shape.expectedHead,
      proofHash: projection.proofHash,
      meterStatus,
      vendorMeterRequired: false,
      externalSaasRelayRequired: false,
      arbitraryShellAllowed: false,
      mergeAuthority: false,
      pcRestartAuthority: false,
      publicReceiptSafe: true,
      secretMaterialReturned: false,
    });
    return Object.freeze({
      ...meterResult,
      verdict: 'COMMAND_EXECUTION_COMPLETE',
      operation: SOVEREIGN_COMMANDER_REMOTE_OPERATION,
      requestId: text(shape.command.requestId),
      result: meterResult,
    });
  }

  if (shape.command.remoteAction === 'controller-lane-status') {
    const controllerLaneStatus = safeControllerLaneStatusProjection(rawMaintenance, projection.processId);
    const statusProofComplete = projection.ok === true
      && projection.finalVerdict === 'SOVEREIGN_COMMANDER_COMMAND_COMPLETED'
      && PROOF_HASH_PATTERN.test(projection.proofHash)
      && projection.processId === shape.command.remoteAction
      && projection.status === 0
      && controllerLaneStatus
      && controllerLaneStatus.readOnly === true
      && controllerLaneStatus.arbitraryShellAllowed === false
      && controllerLaneStatus.sourceMutationAllowed === false
      && controllerLaneStatus.mergeAuthority === false
      && controllerLaneStatus.secretMaterialIncluded === false
      && controllerLaneStatus.unknownMeansGreen === false;
    if (!statusProofComplete) {
      return fail('SOVEREIGN_COMMANDER_REMOTE_CONTROLLER_LANE_STATUS_RECEIPT_INVALID', {
        remoteAction: shape.command.remoteAction,
        proofHashPresent: PROOF_HASH_PATTERN.test(projection.proofHash),
        processIdMatch: projection.processId === shape.command.remoteAction,
        successfulStatus: projection.status === 0,
        publicReceiptSafe: true,
        secretMaterialReturned: false,
      });
    }
    const controllerLaneResult = Object.freeze({
      ok: true,
      finalVerdict: 'SOVEREIGN_COMMANDER_REMOTE_CONTROLLER_LANE_STATUS_COMPLETE',
      remoteAction: shape.command.remoteAction,
      sourceHead: shape.expectedHead,
      proofHash: projection.proofHash,
      controllerLaneStatus,
      vendorMeterRequired: false,
      externalSaasRelayRequired: false,
      arbitraryShellAllowed: false,
      mergeAuthority: false,
      pcRestartAuthority: false,
      publicReceiptSafe: true,
      secretMaterialReturned: false,
    });
    return Object.freeze({
      ...controllerLaneResult,
      verdict: 'COMMAND_EXECUTION_COMPLETE',
      operation: SOVEREIGN_COMMANDER_REMOTE_OPERATION,
      requestId: text(shape.command.requestId),
      result: controllerLaneResult,
    });
  }

  if (shape.command.remoteAction === 'starfield-vr-telemetry-archive') {
    const telemetryArchive = safeStarfieldVrTelemetryArchiveProjection(rawMaintenance, projection.processId);
    const proofComplete = projection.ok === true
      && projection.finalVerdict === 'SOVEREIGN_COMMANDER_COMMAND_COMPLETED'
      && PROOF_HASH_PATTERN.test(projection.proofHash)
      && projection.processId === shape.command.remoteAction
      && projection.status === 0
      && telemetryArchive?.readOnly === true
      && telemetryArchive.rawTelemetryReturned === false
      && telemetryArchive.hostPathsReturned === false
      && telemetryArchive.secretMaterialReturned === false;
    if (!proofComplete) {
      const mcpReply = actionCall.body?.result;
      const mcpError = mcpReply?.isError === true;
      const safeEnvelope = findMaintenanceExecutionEnvelope(rawMaintenance);
      const source = Object.keys(safeEnvelope).length > 0 ? safeEnvelope : rawMaintenance;
      const stdout = String(source?.structuredContent?.stdout || '');
      const marker = 'STARFIELD_VR_TELEMETRY_ARCHIVE_RESULT=';
      const markerLine = stdout.split(/\r?\n/).find((line) => line.startsWith(marker));
      let decoded = null;
      try { decoded = markerLine ? JSON.parse(markerLine.slice(marker.length)) : null; } catch {}
      const reason = projection.ok !== true
        || projection.finalVerdict !== 'SOVEREIGN_COMMANDER_COMMAND_COMPLETED'
        ? 'EXECUTION_ENVELOPE_INVALID'
        : !PROOF_HASH_PATTERN.test(projection.proofHash)
          ? 'PROOF_HASH_MISSING'
          : projection.processId !== shape.command.remoteAction
            ? 'PROCESS_ID_MISMATCH'
            : projection.status !== 0
              ? 'PROCESS_STATUS_INVALID'
              : !markerLine
                ? 'MARKER_MISSING'
                : !decoded
                  ? 'JSON_UNREADABLE'
                  : decoded.ok !== true
                    ? 'ARCHIVE_NOT_READY'
                    : decoded.schemaVersion !== 'stephanos.starfield-vr-telemetry-archive.v1'
                      ? 'SCHEMA_MISMATCH'
                      : 'ARCHIVE_CONTRACT_INVALID';
      const originalEnvelope = mcpReply?.structuredContent;
      const classifiedCode = [
        originalEnvelope?.blocker,
        originalEnvelope?.structuredContent?.blocker,
        originalEnvelope?.structuredContent?.structuredContent?.blocker,
      ].map((value) => text(value)).find((value) => /^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/.test(value)) || '';
      const failure = safeMaintenanceFailureProjection(originalEnvelope, shape.command.remoteAction);
      return fail('SOVEREIGN_COMMANDER_REMOTE_STARFIELD_VR_ARCHIVE_' + reason, {
        remoteAction: shape.command.remoteAction,
        dedicatedToolAdvertised: archiveDedicatedAdvertised,
        fixedMaintenanceFallbackSelected: false,
        mcpToolReturnedError: mcpError,
        commanderBlocker: classifiedCode,
        executionStatus: failure?.status ?? null,
        executionErrorCode: failure?.errorCode || '',
        executionBlocker: failure?.executionBlocker || '',
        proofHashPresent: PROOF_HASH_PATTERN.test(projection.proofHash),
        processIdMatch: projection.processId === shape.command.remoteAction,
        successfulStatus: projection.status === 0,
        archivePresent: telemetryArchive !== null,
        publicReceiptSafe: true, secretMaterialReturned: false,
      });
    }
    const result = Object.freeze({
      ok: true,
      finalVerdict: telemetryArchive.finalVerdict,
      remoteAction: shape.command.remoteAction,
      sourceHead: shape.expectedHead,
      proofHash: projection.proofHash,
      telemetryArchive,
      vendorMeterRequired: false, externalSaasRelayRequired: false,
      arbitraryShellAllowed: false, sourceMutationAllowed: false,
      mergeAuthority: false, pcRestartAuthority: false,
      publicReceiptSafe: true, secretMaterialReturned: false,
    });
    return Object.freeze({
      ...result,
      verdict: 'COMMAND_EXECUTION_COMPLETE',
      operation: SOVEREIGN_COMMANDER_REMOTE_OPERATION,
      requestId: text(shape.command.requestId),
      result,
    });
  }

  if (['report-starfield-vr-telemetry', 'starfield-vr-telemetry-refresh'].includes(shape.command.remoteAction)) {
    const telemetry = safeStarfieldVrTelemetryProjection(rawMaintenance, projection.processId);
    const telemetryProofComplete = projection.ok === true
      && projection.finalVerdict === 'SOVEREIGN_COMMANDER_COMMAND_COMPLETED'
      && PROOF_HASH_PATTERN.test(projection.proofHash)
      && projection.processId === shape.command.remoteAction
      && projection.status === 0
      && telemetry
      && telemetry.primaryTelemetryPublished === true
      && telemetry.rawTelemetryReturned === false
      && telemetry.hostPathsReturned === false
      && telemetry.secretMaterialReturned === false;
    if (!telemetryProofComplete) {
      return fail('SOVEREIGN_COMMANDER_REMOTE_STARFIELD_VR_TELEMETRY_RECEIPT_INVALID', {
        remoteAction: shape.command.remoteAction,
        proofHashPresent: PROOF_HASH_PATTERN.test(projection.proofHash),
        processIdMatch: projection.processId === shape.command.remoteAction,
        successfulStatus: projection.status === 0,
        telemetryProjectionPresent: Boolean(telemetry),
        publicReceiptSafe: true,
        secretMaterialReturned: false,
      });
    }
    const telemetryResult = Object.freeze({
      ok: true,
      finalVerdict: telemetry.degraded
        ? 'SOVEREIGN_COMMANDER_REMOTE_STARFIELD_VR_TELEMETRY_DEGRADED'
        : 'SOVEREIGN_COMMANDER_REMOTE_STARFIELD_VR_TELEMETRY_COMPLETE',
      remoteAction: shape.command.remoteAction,
      sourceHead: shape.expectedHead,
      proofHash: projection.proofHash,
      processId: projection.processId,
      status: projection.status,
      telemetry,
      vendorMeterRequired: false,
      externalSaasRelayRequired: false,
      arbitraryShellAllowed: false,
      mergeAuthority: false,
      pcRestartAuthority: false,
      publicReceiptSafe: true,
      secretMaterialReturned: false,
    });
    return Object.freeze({
      ...telemetryResult,
      verdict: 'COMMAND_EXECUTION_COMPLETE',
      operation: SOVEREIGN_COMMANDER_REMOTE_OPERATION,
      requestId: text(shape.command.requestId),
      result: telemetryResult,
    });
  }

  if (shape.command.remoteAction === 'starfield-vr-resource-preflight') {
    const preflight = safeStarfieldVrResourcePreflightProjection(rawMaintenance);
    const successReceiptProven = preflight?.ok === true
      && PROOF_HASH_PATTERN.test(projection.proofHash)
      && projection.processId === shape.command.remoteAction
      && projection.status === 0
      && projection.finalVerdict === 'SOVEREIGN_COMMANDER_COMMAND_COMPLETED';
    const failureEnvelope = findFailedMaintenanceExecutionEnvelope(rawMaintenance);
    const failedProcessId = text(failureEnvelope?.command?.plan?.processId);
    const failedStatus = strictNativeFailureExitStatusV1(failureEnvelope?.structuredContent?.status);
    const boundedFailureProven = preflight?.ok === false
      && failureEnvelope?.ok === false
      && failureEnvelope?.finalVerdict === 'SOVEREIGN_COMMANDER_EXECUTION_FAILED'
      && failedProcessId === shape.command.remoteAction
      && Number.isInteger(failedStatus)
      && failedStatus !== 0;
    const boundedFailureProofHash = boundedFailureProven
      ? createHash('sha256').update(JSON.stringify({
        expectedHead: shape.expectedHead,
        remoteAction: shape.command.remoteAction,
        processId: failedProcessId,
        status: failedStatus,
        preflight,
      })).digest('hex')
      : '';
    const receiptProven = successReceiptProven
      || (boundedFailureProven && PROOF_HASH_PATTERN.test(boundedFailureProofHash));
    const effectiveProofHash = successReceiptProven ? projection.proofHash : boundedFailureProofHash;
    const effectiveProcessId = successReceiptProven ? projection.processId : failedProcessId;
    const effectiveStatus = successReceiptProven ? projection.status : failedStatus;
    if (!receiptProven || !preflight) {
      return fail('SOVEREIGN_COMMANDER_REMOTE_STARFIELD_VR_PREFLIGHT_RECEIPT_INVALID', {
        remoteAction: shape.command.remoteAction,
        proofHashPresent: PROOF_HASH_PATTERN.test(effectiveProofHash),
        processIdMatch: effectiveProcessId === shape.command.remoteAction,
        boundedStatus: Number.isInteger(effectiveStatus),
      });
    }
    const preflightResult = Object.freeze({
      ok: true,
      preflightPassed: preflight.ok,
      finalVerdict: 'SOVEREIGN_COMMANDER_REMOTE_STARFIELD_VR_PREFLIGHT_COMPLETE',
      remoteAction: shape.command.remoteAction,
      sourceHead: shape.expectedHead,
      proofHash: effectiveProofHash,
      processId: effectiveProcessId,
      status: effectiveStatus,
      preflight,
      vendorMeterRequired: false,
      externalSaasRelayRequired: false,
      arbitraryShellAllowed: false,
      mergeAuthority: false,
      pcRestartAuthority: false,
      publicReceiptSafe: true,
      secretMaterialReturned: false,
    });
    return Object.freeze({
      ...preflightResult,
      verdict: 'COMMAND_EXECUTION_COMPLETE',
      operation: SOVEREIGN_COMMANDER_REMOTE_OPERATION,
      requestId: text(shape.command.requestId),
      result: preflightResult,
    });
  }

  if (shape.command.remoteAction === 'vr-virtual-airlink-acceptance') {
    const acceptance = safeVrVirtualAirLinkAcceptanceProjection(rawMaintenance);
    const successReceiptProven = PROOF_HASH_PATTERN.test(projection.proofHash)
      && projection.processId === shape.command.remoteAction
      && projection.status === 0
      && projection.finalVerdict === 'SOVEREIGN_COMMANDER_COMMAND_COMPLETED';
    const failureEnvelope = findFailedMaintenanceExecutionEnvelope(rawMaintenance);
    const failedProcessId = text(failureEnvelope?.command?.plan?.processId);
    const failedStatus = strictNativeFailureExitStatusV1(failureEnvelope?.structuredContent?.status);
    const boundedFailureProven = acceptance?.ok === false
      && acceptance.finalVerdict === 'SOVEREIGN_COMMANDER_VIRTUAL_AIR_LINK_ACCEPTANCE_FAILED'
      && failureEnvelope?.ok === false
      && failureEnvelope?.finalVerdict === 'SOVEREIGN_COMMANDER_EXECUTION_FAILED'
      && failedProcessId === shape.command.remoteAction
      && failedStatus === 2;
    const boundedFailureProofHash = boundedFailureProven
      ? createHash('sha256').update(JSON.stringify({
        expectedHead: shape.expectedHead,
        remoteAction: shape.command.remoteAction,
        processId: failedProcessId,
        status: failedStatus,
        acceptance,
      })).digest('hex')
      : '';
    const receiptProven = successReceiptProven
      || (boundedFailureProven && PROOF_HASH_PATTERN.test(boundedFailureProofHash));
    const effectiveProofHash = successReceiptProven ? projection.proofHash : boundedFailureProofHash;
    const effectiveProcessId = successReceiptProven ? projection.processId : failedProcessId;
    const effectiveStatus = successReceiptProven ? projection.status : failedStatus;
    if (!receiptProven || !acceptance) {
      return fail('SOVEREIGN_COMMANDER_REMOTE_VR_ACCEPTANCE_RECEIPT_INVALID', {
        remoteAction: shape.command.remoteAction,
        proofHashPresent: PROOF_HASH_PATTERN.test(effectiveProofHash),
        processIdMatch: effectiveProcessId === shape.command.remoteAction,
        boundedStatus: [0, 2].includes(effectiveStatus),
      });
    }
    const acceptanceResult = Object.freeze({
      ok: true,
      acceptancePassed: acceptance.ok,
      finalVerdict: 'SOVEREIGN_COMMANDER_REMOTE_VR_ACCEPTANCE_COMPLETE',
      remoteAction: shape.command.remoteAction,
      sourceHead: shape.expectedHead,
      proofHash: effectiveProofHash,
      processId: effectiveProcessId,
      status: effectiveStatus,
      acceptance,
      vendorMeterRequired: false,
      externalSaasRelayRequired: false,
      arbitraryShellAllowed: false,
      mergeAuthority: false,
      pcRestartAuthority: false,
      publicReceiptSafe: true,
      secretMaterialReturned: false,
    });
    return Object.freeze({
      ...acceptanceResult,
      verdict: 'COMMAND_EXECUTION_COMPLETE',
      operation: SOVEREIGN_COMMANDER_REMOTE_OPERATION,
      requestId: text(shape.command.requestId),
      result: acceptanceResult,
    });
  }

  const runtimeProofRequired = ['prove-vr-atlas-runtime', 'prove-flywheel-runtime'].includes(shape.command.remoteAction);
  const aiProofRequired = shape.command.remoteAction === 'prove-stephanos-ai-commander';
  const browserObservationRequired = shape.command.remoteAction === 'observe-open-stephanos-tabs';
  if (aiProofRequired) {
    const acceptance = projection.aiCommanderAcceptance;
    const actionEnvelopeComplete = projection.ok === true
      && projection.finalVerdict === 'SOVEREIGN_COMMANDER_COMMAND_COMPLETED'
      && PROOF_HASH_PATTERN.test(projection.proofHash)
      && projection.processId === shape.command.remoteAction
      && projection.status === 0;
    if (!actionEnvelopeComplete || !acceptance) {
      // Preserve the precise *safe* gate that failed through the existing
      // public mailbox executionBlocker projection. Previously all these
      // distinct live failures collapsed into RECEIPT_INVALID, hiding whether
      // the Commander action ran, returned a valid envelope, or lost stdout.
      // Do not expose the raw MCP payload, stdout, file paths or credentials.
      const executionBlocker = projection.ok !== true
        ? 'AI_COMMANDER_ACTION_ENVELOPE_MISSING'
        : projection.finalVerdict !== 'SOVEREIGN_COMMANDER_COMMAND_COMPLETED'
          ? 'AI_COMMANDER_ACTION_COMPLETION_UNVERIFIED'
          : !PROOF_HASH_PATTERN.test(projection.proofHash)
            ? 'AI_COMMANDER_ACTION_PROOF_HASH_MISSING'
            : projection.processId !== shape.command.remoteAction
              ? 'AI_COMMANDER_ACTION_ID_MISMATCH'
              : projection.status !== 0
                ? 'AI_COMMANDER_ACTION_STATUS_NOT_ZERO'
                : 'AI_COMMANDER_TYPED_ACCEPTANCE_MISSING';
      return fail('SOVEREIGN_COMMANDER_REMOTE_AI_CHAT_ACCEPTANCE_RECEIPT_INVALID', {
        remoteAction: shape.command.remoteAction,
        executionBlocker,
        proofHashPresent: PROOF_HASH_PATTERN.test(projection.proofHash),
        processIdMatch: projection.processId === shape.command.remoteAction,
        successfulStatus: projection.status === 0,
        typedAcceptancePresent: Boolean(acceptance),
        publicReceiptSafe: true,
        secretMaterialReturned: false,
      });
    }
    // A fixed read-only probe can execute successfully while the observed AI
    // route is offline or incorrectly wired. Preserve its precise sanitised
    // blocker without claiming the action or the Commander is healthy.
    if (acceptance.ok !== true) {
      return fail('SOVEREIGN_COMMANDER_REMOTE_AI_CHAT_ACCEPTANCE_BLOCKED', {
        remoteAction: shape.command.remoteAction,
        acceptanceBlocker: acceptance.blocker,
        executionBlocker: acceptance.blocker,
        toolCalled: acceptance.toolCalled,
        healthAvailable: acceptance.healthAvailable,
        acceptanceProofHash: acceptance.proofHash,
        publicReceiptSafe: true,
        secretMaterialReturned: false,
      });
    }
  }


  const runtimeProofComplete = !runtimeProofRequired
    || runtimeProofCompleteForAction(shape.command.remoteAction, projection.runtimeProof, shape.expectedHead);
  const observationRequired = shape.command.remoteAction === 'battle-bridge-observe';
  const observationComplete = !observationRequired || (
    projection.observation?.ok === true
    && projection.observation?.schemaVersion === 'stephanos.battle-bridge-observation.v1'
    && projection.observation?.hostRole === 'battle-bridge'
    && projection.observation?.readOnly === true
    && projection.observation?.arbitraryShellAllowed === false
    && projection.observation?.secretMaterialIncluded === false
    && projection.observation?.finalVerdict === 'BATTLE_BRIDGE_OBSERVATION_READY'
  );
  const proofComplete = projection.ok === true
    && projection.finalVerdict === 'SOVEREIGN_COMMANDER_COMMAND_COMPLETED'
    && PROOF_HASH_PATTERN.test(projection.proofHash)
    && projection.processId === shape.command.remoteAction
    && projection.status === 0
    && (shape.command.remoteAction !== FLEET_SUPERVISOR_ACTION || fleetSupervisor?.ok === true)
    && runtimeProofComplete
    && observationComplete
    && (!browserObservationRequired || browserObservationCompleteForAction(projection.browserObservation))
    && (!aiProofRequired || projection.aiCommanderAcceptance?.toolCalled === true)
    && (shape.command.remoteAction !== 'reconcile-remote-commander-parity'
      || projection.capabilityParity?.canonicalOwnerGoal === '#2573');
  if (!proofComplete) {
    // Closed diagnostic only: exact execution proof still fails. The GitHub
    // byte-budget compressor retains finalVerdict but can omit executionBlocker.
    // Both carry the same fixed non-secret reason, never native stdout/stderr.
    const receiptFailure = projection.processId && projection.processId !== shape.command.remoteAction
      ? 'COMMANDER_ACTION_PROCESS_ID_MISMATCH'
      : projection.ok !== true || projection.finalVerdict !== 'SOVEREIGN_COMMANDER_COMMAND_COMPLETED'
        ? 'COMMANDER_ACTION_COMPLETION_UNVERIFIED'
        : !PROOF_HASH_PATTERN.test(projection.proofHash)
          ? 'COMMANDER_ACTION_PROOF_HASH_MISSING'
          : !projection.processId
            ? 'COMMANDER_ACTION_PROCESS_ID_UNVERIFIED'
            : !Number.isSafeInteger(projection.status)
              ? 'COMMANDER_ACTION_EXIT_UNVERIFIED'
              : projection.status !== 0
                ? 'COMMANDER_ACTION_NATIVE_EXIT_NONZERO'
                : 'COMMANDER_ACTION_TYPED_PROOF_UNVERIFIED';
    return fail('SOVEREIGN_COMMANDER_REMOTE_RECEIPT_INVALID', {
      remoteAction: shape.command.remoteAction,
      finalVerdict: receiptFailure,
      executionBlocker: receiptFailure,
      proofHashPresent: PROOF_HASH_PATTERN.test(projection.proofHash),
      processIdMatch: projection.processId === shape.command.remoteAction,
      successfulStatus: projection.status === 0,
      runtimeProof: projection.runtimeProof,
      observation: projection.observation,
      capabilityParityPresent: projection.capabilityParity?.canonicalOwnerGoal === '#2573',
      browserObservation: projection.browserObservation,
      publicReceiptSafe: true,
      secretMaterialReturned: false,
    });
  }

  const maintenanceResult = Object.freeze({
    ok: true,
    finalVerdict: 'SOVEREIGN_COMMANDER_REMOTE_MAINTENANCE_COMPLETE',
    remoteAction: shape.command.remoteAction,
    sourceHead: shape.expectedHead,
    proofHash: projection.proofHash,
    processId: projection.processId,
    status: projection.status,
    errorCode: projection.errorCode,
    runtimeProof: projection.runtimeProof,
    aiCommanderAcceptance: projection.aiCommanderAcceptance,
    observation: projection.observation,
    browserObservation: projection.browserObservation,
    meterStatus: projection.meterStatus,
    controllerLaneStatus: projection.controllerLaneStatus,
    controllerActivityPublication: projection.controllerActivityPublication,
    capabilityParity: projection.capabilityParity,
    ...(fleetSupervisor ? { fleetSupervisor } : {}),
    ...(coreDaemonStatus ? { coreDaemonStatus } : {}),
    vendorMeterRequired: false,
    externalSaasRelayRequired: false,
    arbitraryShellAllowed: false,
    mergeAuthority: false,
    pcRestartAuthority: false,
    publicReceiptSafe: true,
    secretMaterialReturned: false,
  });
  if (coreDaemonStatus) {
    // Keep the existing proofComplete decision above. Matching source identity
    // binds this observation; it does not supply native proof or loaded bytes.
    return coreDaemonStatusExecutionEnvelope({
      shape, observedBranch, observedHead, result: maintenanceResult, maintenance: projection,
    });
  }
  return Object.freeze({
    ...maintenanceResult,
    verdict: 'COMMAND_EXECUTION_COMPLETE',
    operation: SOVEREIGN_COMMANDER_REMOTE_OPERATION,
    requestId: text(shape.command.requestId),
    maintenance: projection,
    result: maintenanceResult,
  });
}

export function parseReviewerPreflightV1(stdout, expectedHead) {
  if (typeof stdout !== 'string' || stdout.length > 1024 ||
      typeof expectedHead !== 'string' || !/^[a-f0-9]{40}$/.test(expectedHead)) return null;
  const line = stdout.replace(/\r?\n$/, '');
  try {
    const r = JSON.parse(line);
    if (typeof r.sourceTree !== 'string' || !/^[a-f0-9]{40}$/.test(r.sourceTree) ||
        typeof r.artifactSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(r.artifactSha256) ||
        !Number.isSafeInteger(r.bytes) || r.bytes < 1 || r.bytes > 16777216) return null;
    const safe = { state: 'SOURCE_RECONSTRUCTED', sourceHead: expectedHead,
      sourceTree: r.sourceTree, artifactSha256: r.artifactSha256, bytes: r.bytes,
      installedByAction: false, approvalGranted: false, enrolledByAction: false };
    return JSON.stringify(safe) === line ? Object.freeze(safe) : null;
  } catch { return null; }
}

// Called only after the existing acceptance checks failed. Never forward child text.
export function reviewerPreflightFailureV1(raw, envelope, expectedHead) {
  const action = 'reviewer-install-preflight';
  if (!envelope?.command?.plan) {
    // A prelaunch refusal has no integer exit status, so the execution finder skips it.
    let row = raw;
    for (let depth = 0; depth < 5 && row && typeof row === 'object' && !Array.isArray(row); depth++) {
      if (row.command?.plan) {
        if (row.command.plan.processId !== action || row.command.plan.expectedMain !== expectedHead)
          return 'REVIEWER_PREFLIGHT_BINDING_UNPROVEN';
        if (row.ok === false && row.finalVerdict === 'SOVEREIGN_COMMANDER_EXECUTION_BLOCKED') {
          if (row.blocker === 'REVIEWER_PREFLIGHT_CUSTODY_UNPROVEN') return 'REVIEWER_PREFLIGHT_CUSTODY_UNPROVEN';
          if (row.blocker === 'SOVEREIGN_MAINTENANCE_OWNER_BUSY') return 'REVIEWER_PREFLIGHT_OWNER_BUSY';
          return 'REVIEWER_PREFLIGHT_OWNER_BLOCKED';
        }
        break;
      }
      row = row.structuredContent;
    }
    return 'REVIEWER_PREFLIGHT_ENVELOPE_UNPROVEN';
  }
  const plan = envelope.command.plan;
  if (plan.processId !== action || plan.expectedMain !== expectedHead)
    return 'REVIEWER_PREFLIGHT_BINDING_UNPROVEN';
  const run = envelope.structuredContent;
  if (run?.signal || run?.errorCode || run?.status !== 0) return 'REVIEWER_PREFLIGHT_PROCESS_FAILED';
  if (envelope.ok !== true || envelope.finalVerdict !== 'SOVEREIGN_COMMANDER_COMMAND_COMPLETED')
    return 'REVIEWER_PREFLIGHT_COMPLETION_UNPROVEN';
  if (typeof envelope.proofHash !== 'string' || !PROOF_HASH_PATTERN.test(envelope.proofHash))
    return 'REVIEWER_PREFLIGHT_PROOF_UNPROVEN';
  return 'REVIEWER_PREFLIGHT_OUTPUT_UNPROVEN';
}

// Anchor the private MCP handler identity in the already-required GET_CONFIG
// receipt. HTTP transport session and handler mission UUID are distinct.
function readerConfigOwnerV1(configCall,sessionId) {
  const envelope=sovereignCommanderCompletionEnvelope(configCall);
  const command=envelope.command;
  const uuid4='[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
  const mission=typeof command?.missionId==='string'
    ? new RegExp('^mcp-session-('+uuid4+')$','i').exec(command.missionId) : null;
  const commandPrefix=mission?'mcp-'+mission[1]+'-':'';
  const internalCommandId=value=>Boolean(commandPrefix && typeof value==='string'
    && value.startsWith(commandPrefix) && new RegExp('^'+uuid4+'$','i').test(value.slice(commandPrefix.length)));
  const schema='stephanos.sovereign-commander.v1';
  if (typeof sessionId!=='string' || !sessionId || !configCall?.ok || configCall.sessionId!==sessionId
      || configCall.body?.jsonrpc!=='2.0' || configCall.body.id!==3
      || Object.hasOwn(configCall.body,'error') || configCall.body.result?.isError!==false
      || envelope.schemaVersion!==schema || Object.hasOwn(envelope,'blocker')
      || envelope.receiptRequired!==true || envelope.vendorMeterRequired!==false
      || envelope.externalSaasRelayRequired!==false
      || command?.schemaVersion!==schema || command.operation!=='GET_CONFIG'
      || command.dispatchAllowed!==true || command.plan?.kind!=='config'
      || !internalCommandId(command.commandId)
      || envelope.proofHash!==createHash('sha256').update(JSON.stringify({
        commandId:command.commandId,missionId:command.missionId,operation:command.operation,
        plan:command.plan,contentText:envelope.contentText,structuredContent:envelope.structuredContent,
      })).digest('hex')) return null;
  return Object.freeze({missionId:command.missionId,commandId:command.commandId,internalCommandId});
}

// The HTTP MCP producer emits one direct structured result and its exact
// text representation. An outer/nested contradiction is not a receipt.
function directReviewerMcpEnvelopeV1(call, sessionId, id) {
  if (typeof sessionId !== 'string' || !sessionId || call?.ok !== true
      || call.status !== 200 || call.sessionId !== sessionId || call.transportTimedOut === true
      || call.body?.jsonrpc !== '2.0' || call.body.id !== id
      || Reflect.ownKeys(call.body).length !== 3
      || !['jsonrpc','id','result'].every(key => Object.hasOwn(call.body,key))) return null;
  const result = call.body.result;
  const envelope = result?.structuredContent;
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)
      || typeof envelope.ok !== 'boolean' || Reflect.ownKeys(result).length !== 3
      || !['content','structuredContent','isError'].every(key => Object.hasOwn(result,key))
      || result.isError !== !envelope.ok
      || !Array.isArray(result.content) || result.content.length !== 1
      || result.content[0]?.type !== 'text' || Reflect.ownKeys(result.content[0]).length !== 2
      || result.content[0].text !== JSON.stringify(envelope, null, 2)) return null;
  return envelope;
}

function reviewerProducerCommandReadyV1(command) {
  const fields = ['schemaVersion','commandId','missionId','operation','plan','dispatchAllowed',
    'blockers','receiptRequired','mergeAuthority','leaseSeizureAllowed','pcRestartAuthority',
    'arbitraryUnboundedCommandAllowed','vendorMeterRequired','externalSaasRelayRequired','finalVerdict'];
  return command && typeof command === 'object' && !Array.isArray(command)
    && Reflect.ownKeys(command).length === fields.length
    && fields.every(key => Object.hasOwn(command,key)) && command.receiptRequired === true && command.mergeAuthority === false
    && command.leaseSeizureAllowed === false && command.pcRestartAuthority === false
    && command.arbitraryUnboundedCommandAllowed === false && command.vendorMeterRequired === false
    && command.externalSaasRelayRequired === false && command.finalVerdict === 'SOVEREIGN_COMMANDER_COMMAND_READY'
    && Array.isArray(command.blockers) && command.blockers.length === 0;
}

function reviewerProducerCompletionV1(envelope) {
  const fields = ['ok','schemaVersion','command','contentText','structuredContent','proofHash',
    'receiptRequired','vendorMeterRequired','externalSaasRelayRequired','finalVerdict'];
  return Reflect.ownKeys(envelope).length === fields.length
    && fields.every(key => Object.hasOwn(envelope,key))
    && reviewerProducerCommandReadyV1(envelope.command);
}

function reviewerConfigOwnerV1(configCall, sessionId) {
  const envelope = directReviewerMcpEnvelopeV1(configCall, sessionId, 3);
  if (!envelope?.ok || !reviewerProducerCompletionV1(envelope)
      || envelope.finalVerdict !== 'SOVEREIGN_COMMANDER_COMMAND_COMPLETED'
      || !PROOF_HASH_PATTERN.test(typeof envelope.proofHash === 'string' ? envelope.proofHash : '')) return null;
  return readerConfigOwnerV1(configCall, sessionId);
}

function unknownReviewerPreflightV1(shape, finalVerdict = 'REVIEWER_PREFLIGHT_CORRELATION_UNPROVEN') {
  return fail('REVIEWER_PREFLIGHT_UNPROVEN', {
    remoteAction: shape.command.remoteAction, finalVerdict, publicReceiptSafe: true,
    secretMaterialReturned: false, retryAllowed: false,
  });
}

// Only promote the exact, authenticated producer's correlated source
// observation. This is not an install, approval or enrollment receipt.
export function projectReviewerPreflightV1(actionCall, shape, configCall, sessionId, repositoryRoot) {
  const unknown = () => unknownReviewerPreflightV1(shape);
  const owner = reviewerConfigOwnerV1(configCall, sessionId);
  const envelope = directReviewerMcpEnvelopeV1(actionCall, sessionId, 4);
  const command = envelope?.command;
  const plan = command?.plan;
  const action = 'reviewer-install-preflight';
  const schema = 'stephanos.sovereign-commander.v1';
  const expectedMain = shape.expectedHead;
  const planFields = ['kind', 'processId', 'executable', 'args', 'timeoutMs', 'expectedMain'];
  if (!owner || !envelope || shape.command.remoteAction !== action
      || command?.schemaVersion !== schema || command.operation !== 'MAINTENANCE_ACTION'
      || command.dispatchAllowed !== true || !reviewerProducerCommandReadyV1(command)
      || command.missionId !== owner.missionId
      || !owner.internalCommandId(command.commandId) || command.commandId === owner.commandId
      || !plan || Reflect.ownKeys(plan).length !== planFields.length
      || !planFields.every(key => Object.hasOwn(plan, key))
      || plan.kind !== 'fixed-process' || plan.processId !== action
      || plan.expectedMain !== expectedMain || plan.executable !== process.execPath
      || plan.timeoutMs !== 240000 || !Array.isArray(plan.args) || plan.args.length !== 3
      || plan.args[0] !== resolve(repositoryRoot, 'scripts', 'sovereign-reviewer-preflight.mjs')
      || plan.args[1] !== '--expected-main' || plan.args[2] !== expectedMain) return unknown();

  const execution = envelope.structuredContent;
  if (envelope.ok === false) {
    if (Object.hasOwn(envelope, 'proofHash')
        || !['SOVEREIGN_COMMANDER_EXECUTION_BLOCKED','SOVEREIGN_COMMANDER_EXECUTION_FAILED'].includes(envelope.finalVerdict)
        || typeof envelope.blocker !== 'string' || !envelope.blocker
        || (execution && execution.ok !== false)) return unknown();
    // A guarded timeout can carry an integer exit. Preserve the custody hold
    // before classifying child status. This never permits a retry or release.
    if (envelope.finalVerdict === 'SOVEREIGN_COMMANDER_EXECUTION_BLOCKED'
        && envelope.blocker === SOVEREIGN_MAINTENANCE_CUSTODY_BLOCKER)
      return unknownReviewerPreflightV1(shape, 'REVIEWER_PREFLIGHT_CUSTODY_UNPROVEN');
    return unknownReviewerPreflightV1(shape, reviewerPreflightFailureV1(envelope,
      Number.isInteger(execution?.status) ? envelope : {}, expectedMain));
  }
  const fields = ['ok', 'status', 'stdout', 'stderr', 'signal', 'errorCode'];
  if (!reviewerProducerCompletionV1(envelope) || envelope.schemaVersion !== schema || Object.hasOwn(envelope, 'blocker')
      || envelope.finalVerdict !== 'SOVEREIGN_COMMANDER_COMMAND_COMPLETED'
      || envelope.receiptRequired !== true || envelope.vendorMeterRequired !== false
      || envelope.externalSaasRelayRequired !== false
      || !execution || typeof execution !== 'object' || Array.isArray(execution)
      || Reflect.ownKeys(execution).length !== fields.length
      || !fields.every(key => Object.hasOwn(execution, key))
      || execution.ok !== true || execution.status !== 0 || execution.signal !== ''
      || execution.errorCode !== '' || typeof execution.stdout !== 'string'
      || typeof execution.stderr !== 'string' || execution.stderr.length > 16 * 1024
      || envelope.contentText !== [execution.stdout, execution.stderr].filter(Boolean).join('\n').slice(0, 16 * 1024)
      || typeof envelope.proofHash !== 'string' || !PROOF_HASH_PATTERN.test(envelope.proofHash)
      || envelope.proofHash !== createHash('sha256').update(JSON.stringify({
        commandId: command.commandId, missionId: command.missionId, operation: command.operation,
        plan, contentText: envelope.contentText, structuredContent: execution,
      })).digest('hex')) return unknown();
  const receipt = parseReviewerPreflightV1(execution.stdout, expectedMain);
  if (!receipt) return unknownReviewerPreflightV1(shape, 'REVIEWER_PREFLIGHT_OUTPUT_UNPROVEN');
  const result = Object.freeze({ ok: true, finalVerdict: 'REVIEWER_SOURCE_RECONSTRUCTED',
    remoteAction: action, sourceHead: expectedMain, processId: action, status: 0,
    proofHash: envelope.proofHash, reviewerPreflight: receipt, vendorMeterRequired: false,
    arbitraryShellAllowed: false, mergeAuthority: false, pcRestartAuthority: false,
    publicReceiptSafe: true, secretMaterialReturned: false });
  return Object.freeze({ ...result, verdict: 'COMMAND_EXECUTION_COMPLETE',
    operation: SOVEREIGN_COMMANDER_REMOTE_OPERATION, requestId: text(shape.command.requestId), result });
}

// Only consume the authenticated exchange for this original mailbox request.
// Do not derive authority from a public receipt or a matching marker alone.
// The local native owner consumes the private terminal token; this adapter
// checks the *serialized* envelope from the same authenticated handler.
export function projectReaderInstallV1(actionCall,shape,readerRequest,configCall,sessionId) {
  const remoteAction=shape.command.remoteAction;
  const unknownReader=()=>fail('READER_INSTALL_UNKNOWN_NO_REPLAY',{
    remoteAction,publicReceiptSafe:true,retryAllowed:false,secretMaterialReturned:false});
  const owner=readerConfigOwnerV1(configCall,sessionId);
  const request=owner && createHash('sha256').update(JSON.stringify([
    shape.command.requestId,sessionId,shape.expectedHead,remoteAction,
  ])).digest('hex');
  if (!owner || !actionCall?.ok || actionCall.sessionId!==sessionId
      || actionCall.body?.jsonrpc!=='2.0' || actionCall.body.id!==4
      || Object.hasOwn(actionCall.body,'error')
      || typeof readerRequest!=='string' || !/^[a-f0-9]{64}$/.test(readerRequest)
      || readerRequest!==request || remoteAction!=='install-openclaw-history-reader') return unknownReader();
  const envelope=findMaintenanceExecutionEnvelope(actionCall.body?.result?.structuredContent);
  const execution=envelope?.structuredContent;
  const marker=typeof execution?.stdout==='string'?execution.stdout.trim():'';
  const blocked=/^READER_INSTALL_V1=(OWNER_REQUIRED|RELEASE_REQUIRED|STAGE_REQUIRED|PREFLIGHT_FAILED)$/.exec(marker);
  const command=envelope?.command;
  const schema='stephanos.sovereign-commander.v1';
  const fields=['ok','status','stdout','stderr','signal','errorCode','readerRequest','readerRun','descendantsExcluded'];
  const target=envelope?.schemaVersion===schema && command?.schemaVersion===schema
    && command.operation==='MAINTENANCE_ACTION' && command.dispatchAllowed===true
    && command.missionId===owner.missionId && owner.internalCommandId(command.commandId)
    && command.commandId!==owner.commandId
    && command.plan?.kind==='fixed-process' && command.plan.processId===remoteAction
    && command.plan.expectedMain===shape.expectedHead
    && command.plan.readerRequest===readerRequest && execution?.readerRequest===readerRequest
    && execution.descendantsExcluded===true && typeof execution.readerRun==='string'
    && /^[a-f0-9]{64}$/.test(execution.readerRun)
    && typeof execution==='object' && !Array.isArray(execution)
    && Reflect.ownKeys(execution).length===fields.length
    && fields.every(key=>Object.hasOwn(execution,key))
    && typeof execution.ok==='boolean' && execution.ok===envelope.ok
    && typeof execution.stdout==='string' && execution.stdout===marker
    && execution.signal==='' && execution.errorCode==='' && execution.stderr===''
    && envelope.contentText===marker;
  if (target && blocked && execution.status===22 && envelope.ok===false
      && actionCall.body.result?.isError===true
      && envelope.finalVerdict==='SOVEREIGN_COMMANDER_EXECUTION_FAILED'
      && envelope.blocker==='fixed-process-exit-22' && !Object.hasOwn(envelope,'proofHash'))
    return fail('READER_INSTALL_'+blocked[1],{remoteAction,publicReceiptSafe:true,retryAllowed:false,secretMaterialReturned:false});
  if (!target || envelope.ok!==true || execution?.status!==0
      || actionCall.body.result?.isError!==false
      || envelope.finalVerdict!=='SOVEREIGN_COMMANDER_COMMAND_COMPLETED'
      || Object.hasOwn(envelope,'blocker')
      || envelope.receiptRequired!==true || envelope.vendorMeterRequired!==false
      || envelope.externalSaasRelayRequired!==false
      || marker!=='READER_INSTALL_V1=SOURCE_INSTALLED'
      || envelope.proofHash!==createHash('sha256').update(JSON.stringify({
        commandId:command.commandId,missionId:command.missionId,operation:command.operation,
        plan:command.plan,contentText:envelope.contentText,structuredContent:execution,
      })).digest('hex')) return unknownReader();
  const result=Object.freeze({ok:true,finalVerdict:'READER_SOURCE_INSTALLED_LIVE_UNPROVEN',
    remoteAction,sourceHead:shape.expectedHead,processId:remoteAction,status:0,
    proofHash:envelope.proofHash,liveVerified:false,publicReceiptSafe:true,secretMaterialReturned:false,
    vendorMeterRequired:false,arbitraryShellAllowed:false,mergeAuthority:false,pcRestartAuthority:false});
  return Object.freeze({...result,verdict:'COMMAND_EXECUTION_COMPLETE',
    operation:SOVEREIGN_COMMANDER_REMOTE_OPERATION,requestId:text(shape.command.requestId),result});
}
