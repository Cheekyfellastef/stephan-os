import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,realpath,symlink} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {readIslandDomainClaimScopesV1} from './rescueIslandSupervisedHostV1.mjs';

const A='rescue-island-01',B='rescue-island-02',PROFILE='SUPERVISED_COOPERATIVE_V1';
async function fixture(t) {
  const top=await realpath(await mkdtemp(join(tmpdir(),'island-owned-scope-observation-')));
  t.after(()=>rm(top,{recursive:true,force:true}));
  const canonicalRoot=join(top,'canonical'),sharedWorkspaceRoot=join(top,'workspace');
  await Promise.all([mkdir(canonicalRoot),mkdir(sharedWorkspaceRoot)]);
  function estate(workerId){
    const root=join(sharedWorkspaceRoot,'worktrees',workerId);
    const roots={canonicalRoot,repoRoot:join(root,'repository'),worktreeRoot:join(root,'worktrees'),receiptRoot:join(root,'receipts')};
    return {root,roots,claimsRoot:join(roots.receiptRoot,'claims')};
  }
  async function setup(workerId,{claims=true,markerPatch={}}={}){
    const e=estate(workerId);
    await mkdir(e.roots.receiptRoot,{recursive:true});
    if(claims)await mkdir(e.claimsRoot);
    await writeFile(join(e.roots.receiptRoot,'estate.json'),JSON.stringify({
      schemaVersion:'stephanos.rescue-island-estate.v1',assuranceProfile:PROFILE,workerId,
      ownerIssueNumber:workerId===A?3109:3103,roots:e.roots,...markerPatch,
    }));
    return e;
  }
  async function admitted(workerId,patch={}){
    const e=estate(workerId),taskId=workerId===A?'island-alpha-001':'island-bravo-001';
    const saved={schemaVersion:'stephanos.rescue-island-supervised-admission.v1',
      taskId,workerId,ownerIssueNumber:workerId===A?3109:3103,roots:e.roots,
      assuranceProfile:PROFILE,commentId:1,canonicalPreservationDigest:'a'.repeat(64),
      taskFingerprint:'b'.repeat(64),baseHead:'c'.repeat(40),targetPath:'docs/'+taskId+'.md',...patch};
    const file=join(e.claimsRoot,taskId+'.ADMITTED.json');
    await writeFile(file,JSON.stringify(saved));
    return {file,saved,e};
  }
  const observe=()=>readIslandDomainClaimScopesV1({canonicalRoot,sharedWorkspaceRoot});
  return {top,estate,setup,admitted,observe};
}
const by=(r,id)=>r.domains.find(x=>x.workerId===id);
function noAuthority(r){
  assert.equal(r.observation,'LOCAL_READ_ONLY_UNAUTHENTICATED');
  for(const key of ['completeAtomicInventoryProven','ownershipAuthenticated','sourceMutationAllowed',
    'workerStartAllowed','leaseIssueAllowed','leaseReleaseAllowed','mergeAllowed'])assert.equal(r[key],false);
}

test('missing estate and missing claims are unobserved, not verified empty',async t=>{
  const f=await fixture(t);
  await f.setup(A,{claims:false});
  const r=await f.observe();noAuthority(r);
  assert.equal(by(r,A).observation,'CLAIMS_UNOBSERVED');
  assert.equal(by(r,B).observation,'ESTATE_UNOBSERVED');
});

test('both fixed estates retain incomplete and blocked admissions as occupied with exact scope',async t=>{
  const f=await fixture(t);await f.setup(A);await f.setup(B);
  const a=await f.admitted(A),b=await f.admitted(B);
  const initial=await readFile(a.file,'utf8');
  await writeFile(join(b.e.claimsRoot,b.saved.taskId+'.BLOCKED.json'),JSON.stringify({
    schemaVersion:'stephanos.rescue-island-first-commit-receipt.v1',stage:'BLOCKED',
    taskId:b.saved.taskId,workerId:B,sourceHead:b.saved.baseHead,ownerCommentId:1,
    taskFingerprint:b.saved.taskFingerprint,assuranceProfile:PROFILE,branch:'rescue-island/pilot-'+b.saved.taskId,
  }));
  const r=await f.observe();noAuthority(r);
  for(const [id,saved] of [[A,a.saved],[B,b.saved]]){
    const d=by(r,id);assert.equal(d.observation,'LOCAL_READ_ONLY_NON_ATOMIC');
    assert.equal(d.claims.length,1);assert.deepEqual(d.claims[0].targetPaths,[saved.targetPath]);
    assert.equal(d.claims[0].taskId,saved.taskId);assert.equal(d.claims[0].workerId,id);
    assert.equal(d.claims[0].baseHead,saved.baseHead);assert.equal(d.claims[0].taskFingerprint,saved.taskFingerprint);
  }
  assert.equal(await readFile(a.file,'utf8'),initial);
});

test('forged estate marker holds only that estate and preserves observed peer scopes',async t=>{
  const f=await fixture(t);await f.setup(A,{markerPatch:{ownerIssueNumber:3103}});await f.setup(B);
  await f.admitted(B);const r=await f.observe();noAuthority(r);
  assert.equal(by(r,A).observation,'HELD');assert.equal(by(r,B).claims.length,1);
});

test('orphan stage and malformed/forged admission hold rather than assert empty scope',async t=>{
  const f=await fixture(t);const a=await f.setup(A);await f.setup(B);
  await writeFile(join(a.claimsRoot,'island-orphan-001.CLAIMED.json'),'{}');
  await f.admitted(B,{workerId:A});const r=await f.observe();noAuthority(r);
  assert.equal(by(r,A).observation,'HELD');assert.equal(by(r,B).observation,'HELD');
});

test('redirected claims directory holds without consuming physically unrelated files',async t=>{
  const f=await fixture(t);const a=await f.setup(A,{claims:false});
  await f.setup(B);await f.admitted(B);
  const outside=join(f.top,'outside');await mkdir(outside);
  await symlink(outside,a.claimsRoot,process.platform==='win32'?'junction':'dir');
  const r=await f.observe();noAuthority(r);
  assert.equal(by(r,A).observation,'HELD');assert.equal(by(r,B).claims.length,1);
});

test('new domain observer keeps existing target path restrictions, including dot-prefixed paths',async t=>{
  const f=await fixture(t);await f.setup(A);await f.setup(B);
  await f.admitted(A,{targetPath:'.github/workflows/example.yml'});
  await f.admitted(B,{targetPath:'docs/../escape.md'});
  const r=await f.observe();noAuthority(r);
  assert.equal(by(r,A).observation,'HELD');assert.equal(by(r,B).observation,'HELD');
});
