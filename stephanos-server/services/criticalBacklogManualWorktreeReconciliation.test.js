import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp, mkdir, readFile, writeFile, readdir, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFile, spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {appendMissionEvent, createMissionRecord, reconcileManualWorktreeParking, readMissionRecord} from './missionOrchestratorStore.js';
import {withOriginalSourceLeaseFenceGuard} from './programmeAuthorityService.js';
import {findManualLegacyWorktreeRecoveryV1, recoverManualLegacyWorktree, requiresManualLegacyWorktreeRecoveryV1} from './criticalBacklogConveyorService.js';
import {createMissionWorkerHeartbeatRecord, projectMissionWorkerHeartbeat} from '../../scripts/mission-orchestrator-worker-heartbeat.mjs';

const id = 'critical-2002-goal-building-self-hosting';
const hash = b => createHash('sha256').update(b).digest('hex');
// Test-only execution observation. This fixture is not a qualified production
// producer and supplies no evidence about installed or native execution.
const testOnlyMigrationObservation = async operation => operation();
async function setup(t) {
  const dir = await mkdtemp(join(tmpdir(),'legacy-backlog-'));
  t.after(() => rm(dir,{recursive:true,force:true}));
  const root = join(dir,'missions'), snapshotRoot = join(dir,'snapshots'), workspace = join(dir,'workspace');
  await mkdir(root);
  const options = {root,snapshotRoot};
  const create = missionId => createMissionRecord({
    missionId, operatorIntent:'Test original mission exclusion.', intendedOutcome:'Preserve the first writer.',
    missionKind:'implementation', repository:'Cheekyfellastef/stephan-os', repositoryRoot:join(dir,'repo'),
    branch:'test/'+missionId,worktreePath:join(dir,'tree'),allowedFiles:['shared/agents/**'],
    requiredEvidence:['test'],requiredTests:['node --test test.mjs'],
  },options);
  return {root,snapshotRoot,workspace,create};
}

for (const alias of ['critical-2002-elastic-goal','critical-2002-elastic-goal-retry']) {
  for (const first of [id,alias]) test('first producer retains exclusive identity '+first+' vs '+alias,async t => {
    const f=await setup(t);
    await f.create(first);
    await assert.rejects(f.create(first===id?alias:id),/ALIAS_OCCUPIED/);
    assert.equal((await readdir(f.root)).length,2);
    await f.create('critical-1622-elastic-goal');
  });
}
test('competing creation commits only one identity',async t=>{
  const f=await setup(t);
  const results=await Promise.allSettled([f.create(id),f.create('critical-2002-elastic-goal')]);
  assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
  assert.equal((await readdir(f.root)).length,2);
});
test('partial creation still excludes aliases',async t=>{
  const f=await setup(t);
  await writeFile(join(f.root,id+'.events.ndjson'),'torn');
  await assert.rejects(f.create('critical-2002-elastic-goal'),/ALIAS_OCCUPIED/);
  await assert.rejects(f.create(id),/HISTORY_OCCUPIED/);
});

async function legacy(t) {
  const f=await setup(t);
  const created=await f.create(id);
  const state=created.state;
  const earlier='2026-09-23T17:11:13.883Z';
  const park={missionId:id,eventId:'park-original',eventType:'MISSION_PARKED_FOR_REPAIR',timestamp:earlier};
  state.storeMetadata.lastEventId=park.eventId;
  state.storeMetadata.processedEventIds=['block-original',park.eventId];
  state.currentPhase='WORKTREE_READY';
  state.revision=3;
  state.activeWriter='none';
  state.updatedAt='2026-12-09T09:24:46.009Z';
  state.continuity.parkingStatus='';
  state.continuity.parkedAt=earlier;
  state.dispatch.status='ready';
  state.git.worktreeReady=true;
  state.timeline.push({eventType:'WORKTREE_CREATED_MANUALLY',timestamp:state.updatedAt});
  const log=(await readFile(created.eventPath,'utf8'))+JSON.stringify({eventType:'MISSION_BLOCKED',missionId:id})+'\n'+JSON.stringify(park)+'\n';
  await writeFile(created.eventPath,log);
  await writeFile(created.statePath,JSON.stringify(state));
  const binding={stateSha256:hash(JSON.stringify(state)),journalSha256:hash(log)};
  const run=(assertIdle=async()=>true,overrides={})=>reconcileManualWorktreeParking(id,{
    root:f.root,snapshotRoot:f.snapshotRoot, stateSha256:hash(JSON.stringify(state)),journalSha256:hash(log),
    withLeaseGuard:work=>withOriginalSourceLeaseFenceGuard(work,{root:f.workspace}),
    withMigrationObservation:testOnlyMigrationObservation,assertIdle,...overrides,
  });
  return {...f, ...created,run,log,binding,read:async()=>(await readMissionRecord(id,f)).state};
}

test('refuse unknown occupancy before appending anything',async t=>{
  const f=await legacy(t);
  await assert.rejects(f.run(async()=>false),/CUSTODY_UNPROVEN/);
  assert.equal(await readFile(f.eventPath,'utf8'),f.log);
  assert.equal((await f.read()).currentPhase,'WORKTREE_READY');
});

test('fresh migration requires an observation scope, not a positive caller boolean',async t=>{
  const f=await legacy(t), state=await readFile(f.statePath,'utf8');
  for (const observation of [undefined,async()=>true]) {
    await assert.rejects(f.run(undefined,{withMigrationObservation:observation}),
      /MANUAL_WORKTREE_(?:CUSTODY_REQUIRED|MIGRATION_OBSERVATION_UNPROVEN)/);
    assert.equal(await readFile(f.statePath,'utf8'),state);
    assert.equal(await readFile(f.eventPath,'utf8'),f.log);
  }
});

test('retained migration observation brackets both admission reads and not committed projection',async t=>{
  const f=await legacy(t), seen=[];let retained=false;
  const observation=async operation=>{
    assert.equal(retained,false);retained=true;seen.push('open');
    try { return await operation(); }
    finally {seen.push('close');retained=false;}
  };
  const admission=async()=>{assert.equal(retained,true);seen.push('verify');return true;};
  await f.run(admission,{withMigrationObservation:observation});
  assert.deepEqual(seen,['open','verify','verify','close']);
  const state=await readFile(f.statePath,'utf8'), journal=await readFile(f.eventPath,'utf8');
  await f.run(async()=>assert.fail('committed projection repeated admission'),{
    withMigrationObservation:async()=>assert.fail('committed projection reopened observation')});
  assert.equal(await readFile(f.statePath,'utf8'),state);
  assert.equal(await readFile(f.eventPath,'utf8'),journal);
});

test('observation loss before initial admission leaves state and journal untouched',async t=>{
  const f=await legacy(t), state=await readFile(f.statePath,'utf8');
  await assert.rejects(f.run(async()=>{throw new Error('TEST_OBSERVATION_LOST');}),/TEST_OBSERVATION_LOST/);
  assert.equal(await readFile(f.statePath,'utf8'),state);
  assert.equal(await readFile(f.eventPath,'utf8'),f.log);
});

// Rebind only the two immutable fixture digests so the real production adapter
// reaches its admission path. No production seam accepts caller-supplied proof.
async function fixtureRecoveryAdapter(f) {
  const sourceUrl=new URL('./criticalBacklogConveyorService.js',import.meta.url);
  let source=await readFile(sourceUrl,'utf8');
  for (const [original,replacement] of [
    ['38dcae45a3be2750c34532fea95ba3f2cde7c2bf77403943a775df1af9884d9e',f.binding.stateSha256],
    ['ec83de020fcddbe14279941db5e9df3d592ed7f0c3a267596261c016fc8253db',f.binding.journalSha256],
  ]) {
    assert.equal(source.split(original).length,2);
    source=source.replace(original,replacement);
  }
  source=source.replace(/from (['"])(\.[^'"]+)\1/g,
    (_match,_quote,specifier)=>'from '+JSON.stringify(new URL(specifier,sourceUrl).href));
  return (await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))).recoverManualLegacyWorktree;
}

async function realLegacyWorktree(f) {
  const execute=promisify(execFile);
  const run=(cwd,...args)=>execute('git',args,{cwd,windowsHide:true,env:{...process.env,GIT_OPTIONAL_LOCKS:'0'}});
  const s=await f.read();
  const repoRoot=s.repositoryRoot,tree=s.git.worktreePath;
  await mkdir(repoRoot,{recursive:true});
  await run(repoRoot,'init','-q');
  await writeFile(join(repoRoot,'fixture.txt'),'fixture\n');
  await run(repoRoot,'add','fixture.txt');
  await run(repoRoot,'-c','user.name=fixture','-c','user.email=fixture@example.invalid','commit','-qm','fixture');
  await run(repoRoot,'worktree','add','-q','-b',s.git.branch,tree);
  const head=(await run(repoRoot,'rev-parse','HEAD')).stdout.trim();
  return {repoRoot,tree,head,run};
}

for (const [label,reason,change] of [
  ['different checked-out branch','BRANCH_MISMATCH',async ({run,tree})=>run(tree,'checkout','-qb','retained-by-another-owner')],
  ['dirty tracked bytes','DIRTY',async ({tree})=>writeFile(join(tree,'fixture.txt'),'retained changes\n')],
  ['untracked bytes','DIRTY',async ({tree})=>writeFile(join(tree,'retain.txt'),'retain\n')],
  ['exact clean worktree','EXECUTION_DOMAIN_UNPROVEN',async()=>{}],
]) test('production fresh migration retains '+label,async t=>{
  const f=await legacy(t), fixture=await realLegacyWorktree(f), recover=await fixtureRecoveryAdapter(f);
  const {repoRoot,head,tree,run}=fixture;
  await change(fixture);
  const status=async()=>(await run(tree,'status','--porcelain=v1','--untracked-files=normal')).stdout;
  const before=await readFile(f.statePath,'utf8'), existingStatus=await status();
  await assert.rejects(recover(id,{paths:{orchestratorRoot:f.root,workspaceRoot:f.workspace,
    snapshotRoot:f.snapshotRoot,repoRoot},env:{},expectedHead:head}),new RegExp('MANUAL_WORKTREE_'+reason+'$'));
  assert.equal(await readFile(f.statePath,'utf8'),before);
  assert.equal(await readFile(f.eventPath,'utf8'),f.log);
  assert.equal(await status(),existingStatus);
});

test('production adapter cannot derive migration custody from real malformed RUNNING heartbeats or falsey metadata',async t=>{
  const f=await legacy(t), recover=await fixtureRecoveryAdapter(f);
  const {repoRoot,head}=await realLegacyWorktree(f),now=Date.now();
  const heartbeat=activeClaim=>createMissionWorkerHeartbeatRecord({
    timestampUtc:new Date(now).toISOString(),workerStartedAtUtc:new Date(now-10000).toISOString(),
    repositoryRoot:repoRoot,branch:'main',headSha:head,pid:123,launchIdentityId:'2'.repeat(64),
    lastTickVerdict:'MISSION_WORKER_TICK_RUNNING',activeClaim,
  });
  const malformed=[heartbeat(null),heartbeat({activeTaskId:'task'}),
    heartbeat({activeTaskId:'task',activeReceiptId:'receipt',executionPhase:'!invalid-phase'})];
  for(const record of malformed){
    assert.equal(record.lastTickVerdict,'MISSION_WORKER_TICK_PASS');
    assert.equal(Object.hasOwn(record,'activeTaskId'),false);
  }
  const omitted=malformed[0];
  const records=[...malformed,...['',0,false,null].map(value=>({...omitted,
    activeTaskId:value,activeReceiptId:value,executionPhase:value}))];
  await mkdir(join(f.workspace,'status'),{recursive:true});
  await mkdir(join(f.root,'worker-queue'),{recursive:true});
  const before=await readFile(f.statePath,'utf8');
  for(const record of records){
    assert.equal(projectMissionWorkerHeartbeat(record,{nowUtc:new Date(now).toISOString(),
      expectedRepositoryRoot:repoRoot,expectedHeadSha:head}).valid,true);
    await writeFile(join(f.workspace,'status','mission-orchestrator-worker-heartbeat.json'),JSON.stringify(record));
    await assert.rejects(recover(id,{paths:{orchestratorRoot:f.root,workspaceRoot:f.workspace,
      snapshotRoot:f.snapshotRoot,repoRoot},env:{},expectedHead:head}),/MANUAL_WORKTREE_EXECUTION_DOMAIN_UNPROVEN/);
    assert.equal(await readFile(f.statePath,'utf8'),before);
    assert.equal(await readFile(f.eventPath,'utf8'),f.log);
  }
});
test('lost commit after journal flush keeps capacity occupied and reuses both original events once',async t=>{
  const f=await legacy(t);let n=0;
  await assert.rejects(f.run(async()=>++n===1),/COMMIT_MOVED/);
  assert.equal((await f.read()).currentPhase,'WORKTREE_READY');
  const persisted=await readFile(f.eventPath,'utf8');
  assert.equal(persisted.trim().split('\n').length,5);
  assert.equal((await f.run()).ok,true);
  assert.equal((await f.read()).continuity.parkingStatus,'PARKED_BLOCKED');
  assert.equal(await readFile(f.eventPath,'utf8'),persisted);
  const first=await f.run(), stateBytes=await readFile(f.statePath,'utf8');
  const replay=await f.run();
  assert.equal(replay.eventId,first.eventId);
  assert.equal(replay.attemptId,first.attemptId);
  assert.equal(replay.projectionRecovered,true);
  assert.equal(await readFile(f.statePath,'utf8'),stateBytes);
  assert.equal(await readFile(f.eventPath,'utf8'),persisted);
});
test('never repair torn, unrelated or duplicate history by guessing',async t=>{
  const f=await legacy(t);
  for(const tail of ['{','{}\n','{"eventId":"other"}\n','{}\n{}\n{}\n']){
    await writeFile(f.eventPath,f.log+tail);
    await assert.rejects(f.run());
    assert.equal((await f.read()).revision,3);
  }
});
test('real adapter refuses a different state even with matching identity',async t=>{
  const f=await legacy(t);
  await assert.rejects(recoverManualLegacyWorktree(id,{paths:{orchestratorRoot:f.root,workspaceRoot:f.workspace,
    snapshotRoot:f.snapshotRoot},env:{},expectedHead:'1'.repeat(40)}),/STATE_MOVED/);
});

async function pendingProjection(t) {
  const f=await legacy(t), blockedRoot=join(f.root,'snapshot-file');
  await writeFile(blockedRoot,'Blocks the real snapshot mkdir after state and journal commit.');
  await assert.rejects(f.run(undefined,{snapshotRoot:blockedRoot}),error=>error.code==='EEXIST');
  const committed=await f.read();
  assert.equal(committed.revision,5);
  assert.equal(committed.storeMetadata.manualWorktreeParkingV1.projectionPending,true);
  return {...f,committed};
}

test('same original attempt recovers real snapshot failure without replaying lifecycle events',async t=>{
  const f=await pendingProjection(t), journal=await readFile(f.eventPath,'utf8');
  const result=await f.run();
  assert.equal(result.ok,true);
  assert.equal(result.projectionRecovered,true);
  assert.equal(result.revision,5);
  assert.equal((await f.read()).storeMetadata.manualWorktreeParkingV1.projectionPending,false);
  assert.equal(JSON.parse(await readFile(result.snapshot.path,'utf8')).state,'PARKED_BLOCKED');
  assert.equal(await readFile(f.eventPath,'utf8'),journal);
});

for(const damage of ['missing','corrupt','torn','stale']) test('completed attempt can repair its '+damage+' projection without lifecycle effects',async t=>{
  const f=await legacy(t), first=await f.run();
  const state=await readFile(f.statePath,'utf8'),journal=await readFile(f.eventPath,'utf8');
  if(damage==='missing') await rm(first.snapshot.path);
  else if (damage === 'torn') await writeFile(first.snapshot.path,'{');
  else if (damage === 'stale') {
    const old = JSON.parse(await readFile(first.snapshot.path,'utf8'));
    await writeFile(first.snapshot.path, JSON.stringify({...old, title:'obsolete'}));
  } else await writeFile(first.snapshot.path,'{"state":"foreign"}');
  assert.equal((await discover(f)).missionId,id);
  const recovered=await f.run();
  assert.equal(await discover(f),undefined);
  assert.equal(recovered.eventId,first.eventId);
  assert.equal(recovered.attemptId,first.attemptId);
  assert.equal(JSON.parse(await readFile(first.snapshot.path,'utf8')).state,'PARKED_BLOCKED');
  assert.equal(await readFile(f.statePath,'utf8'),state);
  assert.equal(await readFile(f.eventPath,'utf8'),journal);
});

test('discovery retains pending projection work and stops selecting a completed attempt',()=>{
  for(const missionId of [id,'critical-1418-universal-chat-bootstrap']) {
    assert.equal(requiresManualLegacyWorktreeRecoveryV1({missionId,currentPhase:'WORKTREE_READY'}),true);
    assert.equal(requiresManualLegacyWorktreeRecoveryV1({missionId,currentPhase:'BLOCKED',
      storeMetadata:{manualWorktreeParkingV1:{projectionPending:true}}}),true);
    assert.equal(requiresManualLegacyWorktreeRecoveryV1({missionId,currentPhase:'BLOCKED',
      storeMetadata:{manualWorktreeParkingV1:{projectionPending:false}}}),false);
  }
  for(const missionId of ['critical-1622-elastic-goal','critical-2002-elastic-goal',undefined])
    assert.equal(requiresManualLegacyWorktreeRecoveryV1({missionId,currentPhase:'WORKTREE_READY',
      storeMetadata:{manualWorktreeParkingV1:{projectionPending:true}}}),false);
});

const movedRecords=[
  ['unrelated intent',s=>s.operatorIntent+=' changed'],
  ['source scope',s=>s.allowedFiles.push('unowned.js')],
  ['worktree',s=>s.git.worktreePath+='-foreign'],
  ['later revision',s=>s.revision++],
  ['unmarked old commit',s=>delete s.storeMetadata.manualWorktreeParkingV1],
  ['preimage',s=>s.storeMetadata.manualWorktreeParkingV1.originalStateBytes+=' '],
  ['state hash',s=>s.storeMetadata.manualWorktreeParkingV1.stateSha256='0'.repeat(64)],
  ['journal hash',s=>s.storeMetadata.manualWorktreeParkingV1.journalSha256='0'.repeat(64)],
  ['attempt',s=>s.storeMetadata.manualWorktreeParkingV1.attemptId='0'.repeat(64)],
  ['schema',s=>s.storeMetadata.manualWorktreeParkingV1.schemaVersion='foreign'],
  ['time',s=>s.storeMetadata.manualWorktreeParkingV1.timestamp='2026-12-09T09:24:46.009Z'],
  ['pending type',s=>s.storeMetadata.manualWorktreeParkingV1.projectionPending='true'],
  ['extra marker field',s=>s.storeMetadata.manualWorktreeParkingV1.foreign=true],
];
for(const [name,move] of movedRecords) test('recovery rejects '+name+' without projecting it',async t=>{
  const f=await pendingProjection(t), before=await readFile(f.snapshot.path,'utf8');
  const state=await f.read();move(state);
  const changed=JSON.stringify(state),journal=await readFile(f.eventPath,'utf8');
  await writeFile(f.statePath,changed);
  await assert.rejects(f.run(),/MANUAL_WORKTREE_/);
  assert.equal(await readFile(f.statePath,'utf8'),changed);
  assert.equal(await readFile(f.eventPath,'utf8'),journal);
  assert.equal(await readFile(f.snapshot.path,'utf8'),before);
});

for(const tail of ['{','{}\n','{"eventId":"foreign"}\n'])
  test('committed replay rejects changed journal '+JSON.stringify(tail),async t=>{
    const f=await pendingProjection(t), before=await readFile(f.snapshot.path,'utf8');
    const journal=await readFile(f.eventPath,'utf8');await writeFile(f.eventPath,journal+tail);
    await assert.rejects(f.run(),/MANUAL_WORKTREE_/);
    assert.equal((await f.read()).storeMetadata.manualWorktreeParkingV1.projectionPending,true);
    assert.equal(await readFile(f.snapshot.path,'utf8'),before);
  });

test('pending projection recovers without repeating migration observation or admission',async t=>{
  const f=await pendingProjection(t), journal=await readFile(f.eventPath,'utf8');
  await f.run(async()=>assert.fail('pending projection repeated admission'),{
    withMigrationObservation:async()=>assert.fail('pending projection reopened observation')});
  assert.equal((await f.read()).storeMetadata.manualWorktreeParkingV1.projectionPending,false);
  assert.equal(await readFile(f.eventPath,'utf8'),journal);
});

test('observation response loss after state commit recovers only the same pending projection',async t=>{
  const f=await legacy(t);
  await assert.rejects(f.run(undefined,{withMigrationObservation:async operation=>{
    await operation();throw new Error('TEST_OBSERVATION_RESPONSE_LOST');
  }}),/TEST_OBSERVATION_RESPONSE_LOST/);
  const journal=await readFile(f.eventPath,'utf8');
  assert.equal((await f.read()).storeMetadata.manualWorktreeParkingV1.projectionPending,true);
  assert.equal((await f.run(undefined,{withMigrationObservation:undefined,assertIdle:undefined})).ok,true);
  assert.equal(await readFile(f.eventPath,'utf8'),journal);
  assert.equal((await f.read()).revision,5);
});

test('state moved during awaited custody check is never overwritten at commit',async t=>{
  const f=await legacy(t);let calls=0;
  await assert.rejects(f.run(async()=>{
    if(++calls===2) {const moved=await f.read();moved.operatorIntent+=' new';await writeFile(f.statePath,JSON.stringify(moved));}
    return true;
  }),/COMMIT_MOVED/);
  assert.equal((await f.read()).revision,3);
  assert.match((await f.read()).operatorIntent,/ new$/);
});

for(const target of ['state','journal']) test('first custody wait cannot append reconciliation events after '+target+' moves',async t=>{
  const f=await legacy(t);let calls=0,expectedJournal=f.log;
  await assert.rejects(f.run(async()=>{
    if(++calls===1) {
      if(target==='journal') {
        expectedJournal+='{"eventId":"foreign-arrival"}\n';
        await writeFile(f.eventPath,expectedJournal);
      } else {
        const moved=await f.read();moved.operatorIntent+=' new';
        await writeFile(f.statePath,JSON.stringify(moved));
      }
    }
    return true;
  }),/COMMIT_MOVED/);
  assert.equal(await readFile(f.eventPath,'utf8'),expectedJournal);
  assert.equal((await f.read()).revision,3);
  assert.equal((await readFile(f.eventPath,'utf8')).includes('manual-block-'),false);
});

test('state moved during projection publication is never overwritten by marker completion',async t=>{
  const f=await pendingProjection(t);
  const script=`
    import fs from 'node:fs/promises';
    import {syncBuiltinESMExports} from 'node:module';
    const p=JSON.parse(process.argv[1]),rename=fs.rename;
    fs.rename=async(from,to)=>{
      if(to===p.snapshotPath){
        const moved=JSON.parse(await fs.readFile(p.statePath,'utf8'));
        moved.operatorIntent+=' new';await fs.writeFile(p.statePath,JSON.stringify(moved));
      }
      return rename(from,to);
    };
    syncBuiltinESMExports();
    const {reconcileManualWorktreeParking}=await import(p.store);
    const {withOriginalSourceLeaseFenceGuard}=await import(p.lease);
    try { await reconcileManualWorktreeParking(p.id,{...p,
      withLeaseGuard:fn=>withOriginalSourceLeaseFenceGuard(fn,{root:p.workspace})});
      throw new Error('Expected projection readback refusal');
    } catch(error){if(error.message!=='MANUAL_WORKTREE_PROJECTION_READBACK_FAILED')throw error;}
  `;
  await promisify(execFile)(process.execPath,['--input-type=module','-e',script,JSON.stringify({
    id,root:f.root,snapshotRoot:f.snapshotRoot,snapshotPath:join(f.snapshotRoot,id+'.orchestrator.snapshot.json'),
    statePath:f.statePath,workspace:f.workspace,...f.binding,
    store:new URL('./missionOrchestratorStore.js',import.meta.url).href,
    lease:new URL('./programmeAuthorityService.js',import.meta.url).href})],{windowsHide:true});
  assert.equal((await f.read()).storeMetadata.manualWorktreeParkingV1.projectionPending,true);
  assert.match((await f.read()).operatorIntent,/ new$/);
});

test('separate processes reconcile one retained attempt without duplicate lifecycle events',async t=>{
  const f=await legacy(t);
  const moduleUrl=new URL('./missionOrchestratorStore.js',import.meta.url).href;
  const leaseUrl=new URL('./programmeAuthorityService.js',import.meta.url).href;
  const script=`import {reconcileManualWorktreeParking} from ${JSON.stringify(moduleUrl)};
    import {withOriginalSourceLeaseFenceGuard} from ${JSON.stringify(leaseUrl)};
    const p=JSON.parse(process.argv[1]);
    const r=await reconcileManualWorktreeParking(p.id,{...p,withLeaseGuard:fn=>withOriginalSourceLeaseFenceGuard(fn,{root:p.workspace}),
      withMigrationObservation:async operation=>operation(),assertIdle:async()=>true});
    process.stdout.write(JSON.stringify({eventId:r.eventId,attemptId:r.attemptId,revision:r.revision}));`;
  const run=()=>new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,['--input-type=module','-e',script,JSON.stringify({id,root:f.root,
      snapshotRoot:f.snapshotRoot,workspace:f.workspace,...f.binding})],{windowsHide:true,shell:false,stdio:['ignore','pipe','pipe']});
    let out='',err='';child.stdout.on('data',b=>out+=b);child.stderr.on('data',b=>err+=b);
    child.once('error',reject);child.once('exit',code=>code===0?resolve(JSON.parse(out)):reject(new Error(err)));
  });
  const [first,second]=await Promise.all([run(),run()]);
  assert.deepEqual(first,second);
  assert.equal(first.revision,5);
  assert.equal((await readFile(f.eventPath,'utf8')).trim().split('\n').length,5);
  assert.equal((await f.read()).storeMetadata.manualWorktreeParkingV1.projectionPending,false);
});

test('failed journal sync needs a fresh successful sync after reopen, even with both lines visible',async t=>{
  const f=await legacy(t);
  const script=`
    import fs from 'node:fs/promises';
    import {syncBuiltinESMExports} from 'node:module';
    const p=JSON.parse(process.argv[1]);
    const original=fs.open;
    let syncs=0,writes=0;
    fs.open=async (...args)=>{
      const h=await original(...args);
      if(args[0]===p.eventPath && args[1]==='a'){
        const sync=h.sync.bind(h), write=h.writeFile.bind(h);
        h.writeFile=async (...a)=>{ writes++; return write(...a); };
        h.sync=async ()=>{ syncs++; if(p.fail)throw new Error('TEST_SYNC_FAILED');return sync(); };
      }
      return h;
    };
    syncBuiltinESMExports();
    const {reconcileManualWorktreeParking}=await import(p.store);
    const {withOriginalSourceLeaseFenceGuard}=await import(p.lease);
    try {
      const result=await reconcileManualWorktreeParking(p.id,{...p,
        withLeaseGuard:fn=>withOriginalSourceLeaseFenceGuard(fn,{root:p.workspace}),
        withMigrationObservation:async operation=>operation(),assertIdle:async()=>true});
      process.stdout.write(JSON.stringify({syncs,writes,revision:result.revision}));
    } catch(e) {
      if(e.message!=='TEST_SYNC_FAILED')throw e;
      process.stdout.write(JSON.stringify({syncs,writes,failed:true}));
    }
  `;
  const run=fail=>new Promise((resolve,reject)=>{
    const args={id,fail,root:f.root,eventPath:f.eventPath,snapshotRoot:f.snapshotRoot,
      workspace:f.workspace,...f.binding,store:new URL('./missionOrchestratorStore.js',import.meta.url).href,
      lease:new URL('./programmeAuthorityService.js',import.meta.url).href};
    const child=spawn(process.execPath,['--input-type=module','-e',script,JSON.stringify(args)],
      {windowsHide:true,shell:false,stdio:['ignore','pipe','pipe']});
    let out='',err='';
    child.stdout.on('data',b=>out+=b); child.stderr.on('data',b=>err+=b);
    child.once('error',reject);
    child.once('close',code=>{
      if(code!==0)return reject(new Error(err));
      try { resolve(JSON.parse(out)); } catch(e) { reject(e); }
    });
  });
  assert.deepEqual(await run(true),{syncs:1,writes:1,failed:true});
  const journal=await readFile(f.eventPath,'utf8');
  assert.equal(journal.trim().split('\n').length,5);
  assert.equal((await f.read()).revision,3);
  assert.deepEqual(await run(true),{syncs:1,writes:0,failed:true});
  assert.equal((await f.read()).revision,3);
  assert.deepEqual(await run(false),{syncs:1,writes:0,revision:5});
  assert.equal(await readFile(f.eventPath,'utf8'),journal);
  assert.equal((await f.read()).storeMetadata.manualWorktreeParkingV1.projectionPending,false);
});

test('snapshot flush failure retains the original pending attempt until a durable retry', async t => {
  const f = await legacy(t);
  const script = `
    import fs from 'node:fs/promises';
    import {syncBuiltinESMExports} from 'node:module';
    const p = JSON.parse(process.argv[1]);
    const write = fs.writeFile;
    const rename = fs.rename;
    const order = [];
    fs.rename = async (from, to) => {
      if ((p.fail === 'snapshot' && to === p.snapshotPath)
          || (p.fail === 'completion' && to === p.statePath && order[0]?.[0] === 'snapshot'))
        throw Object.assign(new Error('SIMULATED_EPERM'), {code:'EPERM'});
      return rename(from, to);
    };
    fs.writeFile = async (path, data, options) => {
      const snapshot = path.startsWith(p.snapshotPath + '.tmp-');
      if (snapshot || path.startsWith(p.statePath + '.tmp-')) {
        order.push([snapshot ? 'snapshot' : 'state', options?.flush === true]);
        if (snapshot && options?.flush && p.fail === 'flush') throw new Error('SNAPSHOT_FLUSH_FAILED');
      }
      return write(path, data, options);
    };
    syncBuiltinESMExports();
    const {reconcileManualWorktreeParking} = await import(p.store);
    const {withOriginalSourceLeaseFenceGuard} = await import(p.lease);
    try {
      const result = await reconcileManualWorktreeParking(p.id, {...p,
        withLeaseGuard: fn => withOriginalSourceLeaseFenceGuard(fn, {root:p.workspace}),
        withMigrationObservation:async operation=>operation(),assertIdle: async () => true});
      console.log(JSON.stringify({order, attemptId:result.attemptId}));
    } catch (error) {
      if (!['SNAPSHOT_FLUSH_FAILED','SIMULATED_EPERM'].includes(error.message)) throw error;
      console.log(JSON.stringify({order, failed:true}));
    }
  `;
  const snapshotPath = join(f.snapshotRoot, id + '.orchestrator.snapshot.json');
  const run = async fail => {
    const args = {id, fail, snapshotPath, statePath:f.statePath, root:f.root,
      snapshotRoot:f.snapshotRoot, workspace:f.workspace, ...f.binding,
      store:new URL('./missionOrchestratorStore.js',import.meta.url).href,
      lease:new URL('./programmeAuthorityService.js',import.meta.url).href};
    const {stdout} = await promisify(execFile)(process.execPath,
      ['--input-type=module', '-e', script, JSON.stringify(args)], {windowsHide:true});
    return JSON.parse(stdout);
  };
  assert.deepEqual(await run('flush'), {order:[['state',true],['snapshot',true]], failed:true});
  const pending = (await f.read()).storeMetadata.manualWorktreeParkingV1;
  assert.equal(pending.projectionPending, true);
  const journal = await readFile(f.eventPath, 'utf8');
  const before = await readFile(snapshotPath,'utf8');
  assert.deepEqual(await run('snapshot'), {order:[['snapshot',true]], failed:true});
  assert.equal(await readFile(snapshotPath,'utf8'),before);
  assert.deepEqual(await run('completion'), {order:[['snapshot',true],['state',true]], failed:true});
  assert.deepEqual((await f.read()).storeMetadata.manualWorktreeParkingV1,pending);
  assert.equal((await discover(f)).missionId,id);
  assert.deepEqual(await run(false), {order:[['snapshot',true],['state',true]], attemptId:pending.attemptId});
  assert.equal((await f.read()).storeMetadata.manualWorktreeParkingV1.projectionPending, false);
  assert.equal(JSON.parse(await readFile(snapshotPath, 'utf8')).state, 'PARKED_BLOCKED');
  assert.equal(await readFile(f.eventPath, 'utf8'), journal);
});

const discover = async f => findManualLegacyWorktreeRecoveryV1([await f.read()], f.snapshotRoot);

// Model restart at every complete boundary using bytes produced by the real
// transaction. Torn rows are refusals, never treated as a valid prefix.
for (const cut of ['before append','one event','journal only','pending','projected','complete']) {
  test('parking restart converges at ' + cut, async t => {
    const f = await legacy(t);
    const original = await readFile(f.statePath, 'utf8');
    const first = await f.run();
    const full = await readFile(f.eventPath, 'utf8');
    const snapshot = await readFile(first.snapshot.path, 'utf8');
    const completed = await f.read();
    if (['before append','one event','journal only'].includes(cut)) {
      await writeFile(f.statePath, original);
      if (cut !== 'journal only')
        await writeFile(f.eventPath, full.split('\n').slice(0,cut === 'one event' ? 4 : 3).join('\n') + '\n');
    } else if (cut !== 'complete') {
      const pending = structuredClone(completed);
      pending.storeMetadata.manualWorktreeParkingV1.projectionPending = true;
      await writeFile(f.statePath, JSON.stringify(pending));
    }
    if (!['projected','complete'].includes(cut)) await rm(first.snapshot.path);
    assert.equal(Boolean(await discover(f)), cut !== 'complete');
    const next = await f.run();
    assert.equal(next.attemptId, first.attemptId);
    assert.equal(next.eventId, first.eventId);
    const stable = await readFile(f.statePath,'utf8');
    const events = await readFile(f.eventPath,'utf8');
    assert.equal(events.trim().split('\n').length,5);
    if (cut !== 'before append') {
      assert.equal(events, full);
      assert.equal(await readFile(next.snapshot.path,'utf8'),snapshot);
    }
    assert.equal(await discover(f), undefined);
    assert.equal((await f.run()).snapshot.published, false);
    assert.equal(await readFile(f.statePath,'utf8'), stable);
    assert.equal(await readFile(f.eventPath,'utf8'), events);
  });
}

test('pending projection cannot be stranded by an ordinary transition', async t => {
  const f = await pendingProjection(t);
  await assert.rejects(appendMissionEvent(id, {eventId:'later-cancel',eventType:'MISSION_CANCELLED'}, f),
    /MANUAL_WORKTREE_PROJECTION_PENDING/);
  assert.deepEqual(await f.read(), f.committed);
});

async function laterRevision(t) {
  const f = await legacy(t);
  const first = await f.run();
  const later = await appendMissionEvent(id, {eventId:'later-cancel',eventType:'MISSION_CANCELLED',
    expectedRevision:5,expectedCurrentPhase:'BLOCKED'}, f);
  assert.equal(later.state.revision,6);
  assert.equal(later.state.currentPhase,'CANCELLED');
  await rm(first.snapshot.path);
  return f;
}

for(const stage of ['pending','completed','later']) test('real adapter restores '+stage+' committed projection while fresh migration is held',async t=>{
  const f=stage==='pending'?await pendingProjection(t):stage==='later'?await laterRevision(t):await legacy(t);
  if(stage==='completed') {
    const first=await f.run();await rm(first.snapshot.path);
  }
  const recover=await fixtureRecoveryAdapter(f),state=await readFile(f.statePath,'utf8');
  const journal=await readFile(f.eventPath,'utf8'),before=await f.read();
  const result=await recover(id,{paths:{orchestratorRoot:f.root,workspaceRoot:f.workspace,
    snapshotRoot:f.snapshotRoot,repoRoot:join(f.workspace,'repo')},env:{},expectedHead:'1'.repeat(40)});
  assert.equal(result.ok,true);
  assert.equal(result.revision,before.revision);
  assert.equal(await readFile(f.eventPath,'utf8'),journal);
  if(stage!=='pending')assert.equal(await readFile(f.statePath,'utf8'),state);
  else assert.equal((await f.read()).storeMetadata.manualWorktreeParkingV1.projectionPending,false);
  assert.equal(JSON.parse(await readFile(result.snapshot.path,'utf8')).currentPhase,before.currentPhase);
});

test('concurrent projection repair keeps a legitimate later revision and its exact history', async t => {
  const f = await laterRevision(t);
  const state = await readFile(f.statePath,'utf8'), journal = await readFile(f.eventPath,'utf8');
  assert.equal((await discover(f)).revision,6);
  const results = await Promise.all([f.run(),f.run()]);
  assert.equal(results.filter(r=>r.snapshot.published).length,1);
  for (const r of results) {
    assert.equal(r.projectionOnly,true);
    assert.equal(r.revision,6);
    assert.equal(r.eventId,'later-cancel');
    assert.equal(JSON.parse(await readFile(r.snapshot.path,'utf8')).currentPhase,'CANCELLED');
  }
  assert.equal(await discover(f),undefined);
  assert.equal(await readFile(f.statePath,'utf8'),state);
  assert.equal(await readFile(f.eventPath,'utf8'),journal);
});

for (const damage of ['torn','foreign','stale','moved']) {
  test('later projection refuses ' + damage + ' authority', async t => {
    const f = await laterRevision(t);
    const log = await readFile(f.eventPath,'utf8');
    if (damage === 'torn') await writeFile(f.eventPath,log.slice(0,-3));
    if (damage === 'foreign') await writeFile(f.eventPath,log.replace('later-cancel','foreign-event'));
    if (damage === 'stale') await writeFile(f.eventPath,log.split('\n').slice(0,5).join('\n')+'\n');
    if (damage === 'moved') await writeFile(f.statePath,JSON.stringify({...await f.read(),title:'other'}));
    await assert.rejects(f.run(),/MANUAL_WORKTREE_/);
    await assert.rejects(readFile(f.snapshot.path),{code:'ENOENT'});
  });
}

test('a healthy first snapshot does not mask the other legacy mission or invite an unrelated writer', async t => {
  const f = await legacy(t);
  await f.run();
  const healthy = await f.read();
  const other = {...healthy,missionId:'critical-1418-universal-chat-bootstrap'};
  const foreign = {...healthy,missionId:'critical-2002-elastic-goal'};
  assert.equal(await findManualLegacyWorktreeRecoveryV1([healthy,foreign,other],f.snapshotRoot),other);
  assert.equal(await findManualLegacyWorktreeRecoveryV1([healthy,foreign],f.snapshotRoot),undefined);
});
