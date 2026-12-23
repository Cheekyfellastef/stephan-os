import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, realpathSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {spawnSync} from 'node:child_process';
import {buildReviewerInstallationSourceV1 as build} from './build-sovereign-reviewer-installation-v1.mjs';
import {SOVEREIGN_REVIEWER_PROFILE_FILES_V1 as files} from '../shared/agents/sovereignInstalledReviewerProfileV1.mjs';
import {resolveBattleBridgeGitExecution} from '../shared/agents/battleBridgeExecutionBoundaryV1.mjs';
function fixture(t){
  const root=mkdtempSync(join(realpathSync.native(tmpdir()),'reviewer-install-probe-test-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
  const exe=resolveBattleBridgeGitExecution().executable;
  const git=(args)=>{const r=spawnSync(exe,['-C',root,...args],{encoding:'utf8',env:{...process.env,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:process.platform==='win32'?'NUL':'/dev/null',GIT_AUTHOR_NAME:'Fixture',GIT_AUTHOR_EMAIL:'fixture@example.invalid',GIT_COMMITTER_NAME:'Fixture',GIT_COMMITTER_EMAIL:'fixture@example.invalid'}});assert.equal(r.status,0,r.stderr);return r.stdout.trim();};
  git(['init','-b','main']);git(['remote','add','origin','https://github.com/Cheekyfellastef/stephan-os.git']);
  for(const f of files){const dest=join(root,f);mkdirSync(dirname(dest),{recursive:true});writeFileSync(dest,'fixture source: '+f+'\n');}
  git(['add','.']);git(['commit','-m','fixture']);const head=git(['rev-parse','HEAD']);git(['update-ref','refs/remotes/origin/main',head]);
  return {root,head,git};
}
test('native builder isolates worktree config without changing canonical metadata',t=>{
  const {root,head,git}=fixture(t);const base=build({root,expectedMain:head});
  git(['config','extensions.worktreeConfig','true']);git(['config','--worktree','core.sshCommand','untrusted-fixture-only']);
  const paths=['config','config.worktree','index','HEAD'].map(f=>join(root,'.git',f));const before=paths.map(f=>readFileSync(f));
  if(process.platform==='win32'){const result=build({root,expectedMain:head});assert.equal(result.script,base.script);assert.equal(result.qualified,false);assert.equal(result.installationPerformed,false);}
  else assert.throws(()=>build({root,expectedMain:head}),/CONFIGURATION_UNSAFE/);
  for(let i=0;i<paths.length;i++)assert.deepEqual(readFileSync(paths[i]),before[i]);
  git(['config','--local','core.sshCommand','untrusted-fixture-only']);assert.throws(()=>build({root,expectedMain:head}),/CONFIGURATION_UNSAFE/);
});
test('builder rejects config drift and wrong main',t=>{
  const {root,head}=fixture(t);let count=0;
  const run=(exe,args,opts)=>{const r=spawnSync(exe,args,opts);if(r.status===0&&args.includes('config')&&args.includes('--list')&&++count===2)r.stdout=Buffer.concat([r.stdout,Buffer.from('core.sshcommand\nuntrusted-fixture-only\0')]);return r;};
  assert.throws(()=>build({root,expectedMain:head,run}),/SOURCE_CONTEXT_CHANGED/);
  assert.throws(()=>build({root,expectedMain:'0'.repeat(40)}),/MAIN_MISMATCH/);
});
