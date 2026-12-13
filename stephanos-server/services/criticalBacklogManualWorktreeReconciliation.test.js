import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp, mkdir, readFile, writeFile, readdir, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {createMissionRecord, reconcileManualWorktreeParking, readMissionRecord} from './missionOrchestratorStore.js';
import {withOriginalSourceLeaseFenceGuard} from './programmeAuthorityService.js';
import {recoverManualLegacyWorktree, requiresManualLegacyWorktreeRecoveryV1} from './criticalBacklogConveyorService.js';

const id = 'critical-2002-goal-building-self-hosting';
const hash = b => createHash('sha256').update(b).digest('hex');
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
    withLeaseGuard:work=>withOriginalSourceLeaseFenceGuard(work,{root:f.workspace}),assertIdle,...overrides,
  });
  return {...f, ...created,run,log,binding,read:async()=>(await readMissionRecord(id,f)).state};
}

test('refuse unknown occupancy before appending anything',async t=>{
  const f=await legacy(t);
  await assert.rejects(f.run(async()=>false),/CUSTODY_UNPROVEN/);
  assert.equal(await readFile(f.eventPath,'utf8'),f.log);
  assert.equal((await f.read()).currentPhase,'WORKTREE_READY');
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

for(const damage of ['missing','corrupt']) test('completed attempt can repair its '+damage+' projection without lifecycle effects',async t=>{
  const f=await legacy(t), first=await f.run();
  const state=await readFile(f.statePath,'utf8'),journal=await readFile(f.eventPath,'utf8');
  if(damage==='missing') await rm(first.snapshot.path);
  else await writeFile(first.snapshot.path,'{"state":"foreign"}');
  const recovered=await f.run();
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

test('occupied replay cannot project or clear its retained pending attempt',async t=>{
  const f=await pendingProjection(t), before=await readFile(f.snapshot.path,'utf8');
  await assert.rejects(f.run(async()=>false),/CUSTODY_UNPROVEN/);
  assert.equal((await f.read()).storeMetadata.manualWorktreeParkingV1.projectionPending,true);
  assert.equal(await readFile(f.snapshot.path,'utf8'),before);
});

test('loss of custody after projection retains pending and recovers once on the original attempt',async t=>{
  const f=await legacy(t);let calls=0;
  await assert.rejects(f.run(async()=>++calls!==4),/PROJECTION_READBACK_FAILED/);
  const journal=await readFile(f.eventPath,'utf8');
  assert.equal((await f.read()).storeMetadata.manualWorktreeParkingV1.projectionPending,true);
  assert.equal((await f.run()).ok,true);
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

test('state moved during projection custody recheck is never overwritten by marker completion',async t=>{
  const f=await pendingProjection(t);let calls=0;
  await assert.rejects(f.run(async()=>{
    if(++calls===2) {const moved=await f.read();moved.operatorIntent+=' new';await writeFile(f.statePath,JSON.stringify(moved));}
    return true;
  }),/PROJECTION_READBACK_FAILED/);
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
    const r=await reconcileManualWorktreeParking(p.id,{...p,withLeaseGuard:fn=>withOriginalSourceLeaseFenceGuard(fn,{root:p.workspace}),assertIdle:async()=>true});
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
        withLeaseGuard:fn=>withOriginalSourceLeaseFenceGuard(fn,{root:p.workspace}),assertIdle:async()=>true});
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
