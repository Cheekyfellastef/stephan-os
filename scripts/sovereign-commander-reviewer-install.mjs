// Local interactive Commander entry only. Never register as a mailbox, HTTP,
// generic maintenance or startup action. The independent Windows custodian
// supplies the protected release before use. Nothing here creates approval.
import { createHash } from 'node:crypto';
import { readFileSync, existsSync, lstatSync } from 'node:fs';
import { win32 } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { SOVEREIGN_REVIEWER_PROFILE_FILES_V1 as members } from '../shared/agents/sovereignInstalledReviewerProfileV1.mjs';
import { preflight } from './sovereign-reviewer-preflight.mjs';
import { createBattleBridgeMinimalChildEnvironment } from '../shared/agents/battleBridgeExecutionBoundaryV1.mjs';

const release = String.raw`C:\Program Files\Stephanos\ReviewerFirstInstallV1`;
const gate = win32.join(release,'confirm-sovereign-reviewer-first-install.ps1');
const target = String.raw`C:\Program Files\Stephanos\SovereignReviewerV1`;
const host = win32.join(target,'host.exe');
const shell = String.raw`C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe`;
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
function snapshot(path,limit) {
  const info=lstatSync(path);
  if (!info.isFile() || info.nlink!==1 || info.size<1 || info.size>limit) throw Error('FILE_UNPROVEN');
  const bytes=readFileSync(path);
  if(bytes.length!==info.size) throw Error('FILE_CHANGED');
  return bytes;
}
export function checkCustody(probe, installation, manifestBytes, hostBytes, readMember) {
  const manifest=JSON.parse(manifestBytes.toString('utf8'));
  if (installation.SchemaVersion!=='stephanos.reviewer-installation.v1' ||
      installation.SourceHead!==probe.sourceHead ||
      manifest.SchemaVersion!=='stephanos.reviewer-profile-manifest.v1' ||
      manifest.SourceHead!==probe.sourceHead || manifest.SourceTree!==probe.sourceTree ||
      !Array.isArray(manifest.Files) || manifest.Files.length!==26 ||
      !hostBytes.length || installation.HelperSha256!==digest(hostBytes) ||
      installation.ManifestSha256!==digest(manifestBytes) ||
      ![installation.InstallerSid,installation.ReviewerSid].every(s=>typeof s==='string' && /^S-1-5-21-(?:[0-9]{1,10}-){3}[0-9]{1,10}$/.test(s)) ||
      installation.InstallerSid===installation.ReviewerSid) throw Error('CUSTODY_UNPROVEN');
  // Only fixed profile paths may reach the filesystem. Never trust paths
  // supplied by an installation manifest or infer qualification from hashes.
  let total=0;
  const rows=members.map(Path=>{
    const row=manifest.Files.find(item=>item?.Path===Path);
    if(!row) throw Error('MEMBER_MISSING');
    const bytes=readMember(Path);
    total+=bytes.length;
    const blob=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
    if(total>4194304 || bytes.length>2097152 || row.Sha256!==digest(bytes) || row.GitBlobSha1!==blob)
      throw Error('MEMBER_CHANGED');
    return {Path,GitBlobSha1:blob,Sha256:row.Sha256,ContentBase64:bytes.toString('base64')};
  });
  if(digest(JSON.stringify(rows))!=='175ae7736cb76d4c71a3b54b8b89f3ba423f74621535d87f9872ec19346b2ade')
    throw Error('PROFILE_CHANGED');
  return {state:'INSTALLATION_FILES_MATCH_RECORD',sourceHead:probe.sourceHead,
    sourceTree:probe.sourceTree,qualified:false,enrolledByAction:false,reviewPerformed:false};
}
function run() {
  if(process.platform!=='win32' || !process.stdin.isTTY || !process.stdout.isTTY ||
      process.argv.length!==4 || process.argv[2]!=='--expected-main') throw Error('LOCAL_CONSOLE_REQUIRED');
  const args=process.argv.slice(2);
  const probe=preflight(args);
  const version=win32.join(target,probe.sourceHead);
  if(!existsSync(host)) {
    if(!existsSync(gate) || !existsSync(win32.join(release,'qualified.txt'))) throw Error('CUSTODIAN_RELEASE_REQUIRED');
    if(digest(snapshot(gate,65536))!=='fd5d250c2cabf3166aae84aa5851002e858138409a0ae3f53624cdf9edfe1452')
      throw Error('PROTECTED_GATE_CHANGED');
    if(digest(snapshot(win32.join(release,'package.ps1'),16777216))!==probe.artifactSha256)
      throw Error('RELEASE_MISMATCH');
    // Only a fixed, locally provisioned gate can be elevated. Never elevate
    // the checkout, the source package, Node, or a user-selected command.
    const command=`$ErrorActionPreference='Stop'; $p=Start-Process -FilePath '${shell}' -Verb RunAs -Wait -PassThru -WorkingDirectory 'C:\\Windows\\System32' -ArgumentList '-NoProfile -File "${gate}" -LocalRelease -ExpectedMain ${probe.sourceHead} -ExpectedTree ${probe.sourceTree} -PackageDigest ${probe.artifactSha256} -PackageBytes ${probe.bytes} -PreflightBase64 ${Buffer.from(JSON.stringify(probe)).toString('base64')}'; exit $p.ExitCode`;
    console.log('Requesting Windows consent for the protected Reviewer first installation at '+probe.sourceHead);
    const r=spawnSync(shell,['-NoProfile','-NonInteractive','-Command',command],{
      cwd:'C:\\Windows\\System32',shell:false,env:createBattleBridgeMinimalChildEnvironment(),stdio:'ignore'});
    if(r.error || r.signal || r.status!==0) throw Error('INSTALL_CANCELLED_OR_UNPROVEN');
  }
  const current=preflight(args);
  if(JSON.stringify(current)!==JSON.stringify(probe)) throw Error('SOURCE_CHANGED');
  return checkCustody(current,JSON.parse(snapshot(win32.join(version,'installation.json'),65536)),
    snapshot(win32.join(version,'manifest.json'),1048576),snapshot(host,33554432),
    path=>snapshot(win32.join(version,'source',path),2097152));
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  try { console.log(JSON.stringify(run())); }
  catch(e) {
    const reason=/^[A-Z_]{1,80}$/.test(e.message)?e.message:'INSTALL_UNPROVEN';
    console.log(JSON.stringify({state:reason,qualified:false,reviewPerformed:false}));
    process.exitCode=2;
  }
}
