import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {spawn} from 'node:child_process';
import {existsSync,writeFileSync} from 'node:fs';
import {mkdtemp, mkdir, readFile, writeFile, readdir, rename, rm, realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {appendMissionEvent, createMissionRecord, legacyMissionOwner, readMissionRecord, runWithMissionStatePrecondition, runWithOriginalMissionWriteFence} from './missionOrchestratorStore.js';
import {publishMissionWorkerAction} from './missionOrchestratorWorkerService.js';
import {claimNextMissionWorkerItem, processNextSignedOpenClawItem} from './missionOrchestratorWorkerConsumer.js';
import {issueOpenClawGitHubAuthorization, verifyOpenClawGitHubAuthorization} from '../../shared/agents/openClawGitHubAuthorization.mjs';
import {createExactWorkerActionGrant} from '../../shared/agents/durableFlywheelControllerVNext.mjs';
import {BUILD_LANE_CAPACITY_RECEIPT_SCHEMA, forgeLifeboatAuthorityReceiptId, forgeLifeboatProofRef}
  from '../../shared/agents/missionControllerCapacityRouterV1.mjs';

const original='critical-2002-goal-building-self-hosting';
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function removeOwnedFixture(directory,expectedPhysical) {
  const physical=await realpath(directory),parent=await realpath(tmpdir());
  assert.equal(dirname(physical),parent);
  assert.equal(physical,expectedPhysical,'cleanup must retain the physical directory captured at creation');
  assert.match(basename(physical),/^original-(?:claim|handoff)-fence-[A-Za-z0-9]+$/);
  await rm(physical,{recursive:true,force:false});
}

async function addHistoricalFamilyIdentity(f,missionId,shape) {
  const seedOptions={...f.options,root:join(f.directory,'historical-seed',missionId),
    snapshotRoot:join(f.directory,'historical-snapshot',missionId)};
  const seed=await createMissionRecord({missionId,operatorIntent:'Disposable historical family estate.',
    intendedOutcome:'Competing physical records remain occupied without interpretation.',missionKind:'implementation',
    repository:f.created.state.repository,repositoryRoot:f.created.state.repositoryRoot,
    branch:'openclaw/original-claim-test',worktreePath:f.created.state.git.worktreePath,
    allowedFiles:['shared/agents/**'],requiredEvidence:['test'],requiredTests:['fixture']},seedOptions);
  if(shape==='advanced-complete') await appendMissionEvent(missionId,{eventId:'historical-worktree-ready',
    eventType:'WORKTREE_READY',worktreePath:seed.state.git.worktreePath,clean:true,
    receipt:{receiptId:'historical-worktree-proof',requirement:'isolated worktree',source:'test',
      evidenceType:'command-output',verified:true,exitCode:0}},seedOptions);
  const destination=shape==='uppercase-history'?missionId.toUpperCase():missionId;
  if(['complete','advanced-complete','state-only'].includes(shape))
    await writeFile(join(f.options.root,destination+'.state.json'),await readFile(seed.statePath));
  if(['complete','advanced-complete','events-only','uppercase-history'].includes(shape))
    await writeFile(join(f.options.root,destination+'.events.ndjson'),await readFile(seed.eventPath));
  if(shape==='malformed-history') await writeFile(join(f.options.root,destination+'.events.ndjson'),'{');
  if(shape==='terminal-looking') await writeFile(join(f.options.root,destination+'.state.json'),
    JSON.stringify({missionId,currentPhase:'COMPLETE',dispatch:{status:'complete'}}));
  if(shape==='directory-state') await mkdir(join(f.options.root,destination+'.state.json'));
}

async function queueFileBytes(root,prefix='') {
  const files={};
  for(const entry of (await readdir(root,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))) {
    const name=prefix+entry.name;
    if(entry.isDirectory())Object.assign(files,await queueFileBytes(join(root,entry.name),name+'/'));
    else files[name]=(await readFile(join(root,entry.name))).toString('base64');
  }
  return files;
}

const familyCases=[
  [original,'critical-2002-elastic-goal-retry','complete'],
  ['critical-2002-elastic-goal-retry',original,'advanced-complete'],
  ['critical-2002-elastic-goal-retry','critical-2002-elastic-goal.second','complete'],
  ['critical-2002-elastic-goal-retry',original,'events-only'],
  ['critical-2002-elastic-goal-retry','critical-2002-elastic-goal.second','state-only'],
  [original,'critical-2002-elastic-goal-retry','malformed-history'],
  [original,'critical-2002-elastic-goal-retry','terminal-looking'],
  ['critical-2002-elastic-goal-retry','critical-2002-elastic-goal.second','directory-state'],
  [original,'critical-2002-elastic-goal-retry','uppercase-history'],
];
for(const [missionId,other,shape]of familyCases)
  test('canonical family admission holds publication, claim and append for '+missionId+' with '+shape+' '+other,async t=>{
    const f=await fixture(t,missionId,{withGrant:true});
    const verified=verifyOpenClawGitHubAuthorization(f.item.payload.authorization,f.publicKeyPem);
    assert.equal(verified.finalVerdict,'STEPHANOS_AUTHORIZATION_VERIFIED');
    await addHistoricalFamilyIdentity(f,other,shape);
    for(const bucket of ['pending','processing','completed','failed'])
      await mkdir(join(f.options.queueRoot,'openclaw-signed',bucket),{recursive:true});
    const before={state:await readFile(f.created.statePath),journal:await readFile(f.created.eventPath),
      queue:await queueFileBytes(f.options.queueRoot)};
    const unchanged=async()=>{
      assert.deepEqual(await readFile(f.created.statePath),before.state);
      assert.deepEqual(await readFile(f.created.eventPath),before.journal);
      assert.deepEqual(await queueFileBytes(f.options.queueRoot),before.queue);
    };
    await assert.rejects(publishMissionWorkerAction(f.created.state,f.options),{message:'LEGACY_MISSION_ALIAS_OCCUPIED'});
    await unchanged();
    await assert.rejects(claimNextMissionWorkerItem('openclaw-signed',f.options),{message:'LEGACY_MISSION_ALIAS_OCCUPIED'});
    await unchanged();
    await assert.rejects(appendMissionEvent(missionId,{eventId:'family-guard-must-not-append',eventType:'WORKTREE_READY',
      worktreePath:f.created.state.git.worktreePath,clean:true},f.options),{message:'LEGACY_MISSION_ALIAS_OCCUPIED'});
    await unchanged();
  });

test('post-rename canonical handoff append refuses a newly discovered family history and preserves exact processing custody',async t=>{
  const f=await handoffFixture(t,original);let checks=0;const diagnostics=[];
  const before={state:await readFile(f.created.statePath),journal:await readFile(f.created.eventPath)};
  const processing=join(f.options.queueRoot,'foundry-forge','processing',f.options.actionGrant.actionId+'.json');
  const claim=await claimNextMissionWorkerItem('foundry-forge',{...f.options,
    onPendingQueueDiagnostic:d=>diagnostics.push(d),assertClaimCustody:()=>{
      if(++checks===2){
        assert.equal(existsSync(processing),true,'this custody check follows the actual rename');
        // A disposable historical arrival outside the cooperative producer
        // contract; the canonical append must still refuse before mutation.
        writeFileSync(join(f.options.root,'critical-2002-elastic-goal-retry.events.ndjson'),'{');
      }
    }});
  assert.equal(claim,null);assert.equal(checks,2);
  assert.equal(diagnostics.at(-1).reason,'LEGACY_MISSION_ALIAS_OCCUPIED');
  assert.equal(diagnostics.at(-1).recoveryDisposition,'ORIGINAL_PROCESSING_RETAINED');
  assert.deepEqual(await readFile(processing),f.pendingBytes);
  await assert.rejects(readFile(f.publication.path),{code:'ENOENT'});
  assert.deepEqual(await readFile(f.created.statePath),before.state);
  assert.deepEqual(await readFile(f.created.eventPath),before.journal);
});

test('unrecognized mission families retain ordinary canonical publication, pickup and append',async t=>{
  const f=await fixture(t,'unrelated-first-mission');
  await addHistoricalFamilyIdentity(f,'unrelated-second-mission','malformed-history');
  await rm(f.publication.path);
  const published=await publishMissionWorkerAction(f.created.state,f.options);
  assert.equal(published.published,true,JSON.stringify(published));
  const claim=await claimNextMissionWorkerItem('openclaw-signed',f.options);assert.ok(claim);
  assert.equal(claim.pickupProof.state,'NOT_AGENT_HANDOFF');
  const result=await appendMissionEvent(f.created.state.missionId,{eventId:'nonlegacy-worktree-ready',
    eventType:'WORKTREE_READY',worktreePath:f.created.state.git.worktreePath,clean:true},f.options);
  assert.equal(result.state.revision,f.created.state.revision+1);
});

test('legacy family inventory counts all root entries and refuses an incomplete census at its fixed bound',async t=>{
  const f=await fixture(t);const filler=4093;
  for(let offset=0;offset<filler;offset+=128)
    await Promise.all(Array.from({length:Math.min(128,filler-offset)},(_,i)=>
      writeFile(join(f.options.root,'unrelated-inventory-'+(offset+i)),'')));
  const admitted=await runWithMissionStatePrecondition(original,{},()=>true,f.options);
  assert.equal(admitted.result,true,'4093 unrelated entries + state/history/held lock is the complete 4096-entry boundary');
  await writeFile(join(f.options.root,'one-extra-unrelated-entry'),'');
  let invoked=false;
  const before={state:await readFile(f.created.statePath),journal:await readFile(f.created.eventPath),
    queue:await queueFileBytes(f.options.queueRoot)};
  await assert.rejects(runWithMissionStatePrecondition(original,{},()=>{invoked=true;},f.options),
    {message:'LEGACY_MISSION_ALIAS_OCCUPIED'});
  assert.equal(invoked,false);
  assert.deepEqual(await readFile(f.created.statePath),before.state);
  assert.deepEqual(await readFile(f.created.eventPath),before.journal);
  assert.deepEqual(await queueFileBytes(f.options.queueRoot),before.queue);
});

for(const missionId of [original,'critical-2002-elastic-goal-retry']) {
  test('uppercase recognized identity retains canonical alias-alone publication, pickup and append for '+missionId,async t=>{
    const uppercase=missionId.toUpperCase(),f=await fixture(t,uppercase,{withGrant:true});
    assert.equal(f.created.state.missionId,missionId);
    const guarded=await runWithMissionStatePrecondition(uppercase,{},state=>state.missionId,f.options);
    assert.equal(guarded.result,missionId);
    const claim=await claimNextMissionWorkerItem('openclaw-signed',f.options);assert.ok(claim);
    assert.equal(claim.item.missionId,missionId);
    const verified=verifyOpenClawGitHubAuthorization(claim.item.payload.authorization,f.publicKeyPem);
    assert.equal(verified.finalVerdict,'STEPHANOS_AUTHORIZATION_VERIFIED');
    const result=await appendMissionEvent(uppercase,{eventId:'uppercase-worktree-ready',eventType:'WORKTREE_READY',
      worktreePath:f.created.state.git.worktreePath,clean:true},f.options);
    assert.equal(result.state.missionId,missionId);assert.equal(result.state.revision,f.created.state.revision+1);
    if(missionId!==original)await assert.rejects(readFile(join(f.options.root,original+'.state.json')),{code:'ENOENT'});
  });
  test('uppercase recognized identity cannot skip occupied family admission for '+missionId,async t=>{
    const uppercase=missionId.toUpperCase(),f=await fixture(t,uppercase,{withGrant:true});
    const other=missionId===original?'critical-2002-elastic-goal-retry':original;
    await addHistoricalFamilyIdentity(f,other,'events-only');
    const before={state:await readFile(f.created.statePath),journal:await readFile(f.created.eventPath),
      pending:await readFile(f.publication.path)};
    await assert.rejects(runWithMissionStatePrecondition(uppercase,{},()=>assert.fail('occupied callback ran'),f.options),
      {message:'LEGACY_MISSION_ALIAS_OCCUPIED'});
    await assert.rejects(appendMissionEvent(uppercase,{eventId:'uppercase-must-not-append',eventType:'WORKTREE_READY'},f.options),
      {message:'LEGACY_MISSION_ALIAS_OCCUPIED'});
    await assert.rejects(createMissionRecord({...f.created.state,missionId:'CRITICAL-2002-ELASTIC-GOAL.NEW',
      branch:f.created.state.git.branch},f.options),{message:'LEGACY_MISSION_ALIAS_OCCUPIED'});
    await assert.rejects(readFile(join(f.options.root,'critical-2002-elastic-goal.new.state.json')),{code:'ENOENT'});
    assert.deepEqual(await readFile(f.created.statePath),before.state);
    assert.deepEqual(await readFile(f.created.eventPath),before.journal);
    assert.deepEqual(await readFile(f.publication.path),before.pending);
  });
}

test('an unscoped poll defers one occupied family and proves an unrelated canonical signed pickup',async t=>{
  const f=await fixture(t),diagnostics=[];
  await addHistoricalFamilyIdentity(f,'critical-2002-elastic-goal-retry','events-only');
  const other=await createMissionRecord({...f.created.state,missionId:'unrelated-positive-mission',
    branch:f.created.state.git.branch,worktreePath:f.created.state.git.worktreePath},f.options);
  const publication=await publishMissionWorkerAction(other.state,f.options);assert.equal(publication.published,true,JSON.stringify(publication));
  const heldBytes=await readFile(f.publication.path);
  const claim=await claimNextMissionWorkerItem('openclaw-signed',{...f.options,onPendingQueueDiagnostic:d=>diagnostics.push(d)});
  assert.ok(claim);assert.equal(claim.item.missionId,other.state.missionId);
  assert.equal(claim.pickupProof.state,'NOT_AGENT_HANDOFF');
  const verified=verifyOpenClawGitHubAuthorization(claim.item.payload.authorization,f.publicKeyPem);
  assert.equal(verified.finalVerdict,'STEPHANOS_AUTHORIZATION_VERIFIED');
  assert.equal(diagnostics[0].missionId,original);assert.equal(diagnostics[0].reason,'LEGACY_MISSION_ALIAS_OCCUPIED');
  assert.deepEqual(await readFile(f.publication.path),heldBytes);
  const sourceRevision='a'.repeat(40),actionGrant=createExactWorkerActionGrant({observedAtUtc:new Date().toISOString(),
    criticalBacklog:{activeMission:f.created.state}},sourceRevision);
  await assert.rejects(claimNextMissionWorkerItem('openclaw-signed',{...f.options,sourceRevision,actionGrant}),
    {message:'LEGACY_MISSION_ALIAS_OCCUPIED'});
  assert.deepEqual(await readFile(f.publication.path),heldBytes);
});

async function fixture(t,missionId=original,{withGrant=false}={}) {
  const directory=await mkdtemp(join(tmpdir(),'original-claim-fence-'));
  const physical=await realpath(directory);t.after(()=>removeOwnedFixture(directory,physical));
  const {privateKey,publicKey}=generateKeyPairSync('ed25519');
  const options={root:join(directory,'missions'),snapshotRoot:join(directory,'snapshots'),
    queueRoot:join(directory,'queue'),privateKeyPem:privateKey.export({type:'pkcs8',format:'pem'})};
  const created=await createMissionRecord({missionId,operatorIntent:'Preserve original source ownership.',
    intendedOutcome:'A stale signed operation cannot cross the original owner fence.',missionKind:'implementation',
    repository:'Cheekyfellastef/stephan-os',repositoryRoot:'C:\\repo',branch:'openclaw/original-claim-test',
    worktreePath:'C:\\worktree',allowedFiles:['shared/agents/**'],requiredEvidence:['test'],
    requiredTests:['node --test focused.test.mjs']},options);
  if(withGrant){
    options.sourceRevision='a'.repeat(40);
    options.actionGrant=structuredClone(createExactWorkerActionGrant({observedAtUtc:new Date().toISOString(),
      criticalBacklog:{activeMission:created.state}},options.sourceRevision));
    assert.ok(options.actionGrant,'the canonical controller must issue this exact fixture action');
  }
  const publication=await publishMissionWorkerAction(created.state,options);
  assert.equal(publication.published,true);
  const item=JSON.parse(await readFile(publication.path,'utf8'));
  return {directory,options,created,publication,item,publicKeyPem:publicKey.export({type:'spki',format:'pem'})};
}

function childClaim(options,adapter='openclaw-signed',extraSource='') {
  const consumer=new URL('./missionOrchestratorWorkerConsumer.js',import.meta.url).href;
  const source=`import {claimNextMissionWorkerItem} from ${JSON.stringify(consumer)};
    const p=JSON.parse(process.argv[1]);process.stdout.write('READY\\n');
    ${extraSource}
    try{const result=await claimNextMissionWorkerItem(p.adapter,p.options);
      process.stdout.write(JSON.stringify({claimed:Boolean(result)})+'\\n');}
    catch(error){process.stdout.write(JSON.stringify({claimed:false,error:error.message})+'\\n');}`;
  const env={...process.env};delete env.NODE_TEST_CONTEXT;
  const {privateKeyPem,...claimOptions}=options;
  const child=spawn(process.execPath,['--input-type=module','-e',source,JSON.stringify({options:claimOptions,adapter})],
    {env,windowsHide:true,shell:false,stdio:['ignore','pipe','pipe']});
  let out='',err='',readyResolve;
  const ready=new Promise(resolve=>{readyResolve=resolve;});
  child.stdout.on('data',data=>{out+=data;if(out.includes('READY\n'))readyResolve();});
  child.stderr.on('data',data=>{err+=data;});
  const done=new Promise((resolve,reject)=>{
    child.once('error',reject);
    child.once('close',code=>code===0?resolve(JSON.parse(out.trim().split('\n').at(-1))):reject(new Error(err)));
  });
  return {ready,done};
}

const originalMissions=[original,'critical-2002-elastic-goal-retry',
  'critical-1418-universal-chat-bootstrap','critical-1418-elastic-goal.retry'];
for(const missionId of originalMissions) {
  test('current signed action retains normal pickup for '+missionId,async t=>{
    const f=await fixture(t,missionId);
    const claim=await claimNextMissionWorkerItem('openclaw-signed',f.options);
    assert.equal(claim.item.actionId,f.item.actionId);
    assert.equal(await claimNextMissionWorkerItem('openclaw-signed',f.options),null);
  });

  test('earlier revision signed action cannot execute after manual r3 for '+missionId,async t=>{
    const f=await fixture(t,missionId),diagnostics=[];
    const state={...f.created.state,currentPhase:'WORKTREE_READY',revision:3};
    await writeFile(f.created.statePath,JSON.stringify(state));
    let executions=0;
    const result=await processNextSignedOpenClawItem({...f.options,
      onPendingQueueDiagnostic:d=>diagnostics.push(d),
      executeSignedOperation:async()=>{executions++;assert.fail('stale signed action executed');},
      inspectSignedOperation:async()=>assert.fail('stale signed action inspected')});
    assert.equal(result.processed,false);
    assert.equal(executions,0);
    assert.equal(diagnostics.at(-1).reason,'MISSION_WORKER_ORIGINAL_ACTION_STATE_CHANGED');
    assert.equal(await readFile(f.publication.path,'utf8'),JSON.stringify(f.item,null,2)+'\n');
    assert.deepEqual(await readdir(join(f.options.queueRoot,'openclaw-signed','processing')),[]);
  });

  test('signed pickup waits for the original owner lock before rename for '+missionId,async t=>{
    const f=await fixture(t,missionId);let release,entered;
    const enteredPromise=new Promise(resolve=>{entered=resolve;});
    const held=runWithMissionStatePrecondition(missionId,{},async()=>{
      entered();await new Promise(resolve=>{release=resolve;});
      await writeFile(f.created.statePath,JSON.stringify({...f.created.state,currentPhase:'WORKTREE_READY',revision:3}));
    },f.options);
    await enteredPromise;
    const child=childClaim(f.options);
    try {
      await child.ready;
      assert.equal(await Promise.race([child.done.then(()=>true),pause(120).then(()=>false)]),false);
      assert.deepEqual(await readdir(join(f.options.queueRoot,'openclaw-signed','processing')),[]);
      assert.match(await readFile(join(f.options.root,legacyMissionOwner(missionId)+'.lock'),'utf8'),/pid/);
    } finally {release();await held;}
    assert.deepEqual(await child.done,{claimed:false});
  });
}

test('signed request copied into a different adapter remains pending and cannot claim',async t=>{
  const f=await fixture(t),diagnostics=[];
  const target=join(f.options.queueRoot,'verification','pending');await mkdir(target,{recursive:true});
  const moved=join(target,f.item.actionId+'.json');
  await rename(f.publication.path,moved);
  await writeFile(moved,JSON.stringify({...f.item,adapter:'verification'}));
  assert.equal(await claimNextMissionWorkerItem('verification',{...f.options,onPendingQueueDiagnostic:d=>diagnostics.push(d)}),null);
  assert.equal(diagnostics.at(-1).reason,'MISSION_WORKER_ORIGINAL_ACTION_STATE_CHANGED');
  assert.deepEqual(await readdir(join(f.options.queueRoot,'verification','processing')),[]);
  assert.ok(await readFile(moved));
});

for(const [actionKind,adapter] of [
  ['evidence-judgment','verification'],['github-inspection','openclaw-github-readonly'],
  ['local-deployment','openclaw-local-deployment'],['forge-escrow-publication','forge-publication'],
  ['agent-handoff','codex'],
]) test('manual r3 rejects earlier '+actionKind+' before processing rename',async t=>{
  const f=await fixture(t),diagnostics=[];
  await rm(f.publication.path);
  await writeFile(f.created.statePath,JSON.stringify({...f.created.state,currentPhase:'WORKTREE_READY',revision:3}));
  const payload={actionKind,actionId:f.item.actionId,missionId:original};
  if (['agent-handoff','forge-escrow-publication','github-inspection'].includes(actionKind)) payload.adapter=adapter;
  const pending=join(f.options.queueRoot,adapter,'pending');await mkdir(pending,{recursive:true});
  await writeFile(join(pending,f.item.actionId+'.json'),JSON.stringify({...f.item,adapter,payload}));
  assert.equal(await claimNextMissionWorkerItem(adapter,{...f.options,onPendingQueueDiagnostic:d=>diagnostics.push(d)}),null);
  assert.equal(diagnostics.at(-1).reason,'MISSION_WORKER_ORIGINAL_ACTION_STATE_CHANGED');
  assert.deepEqual(await readdir(join(f.options.queueRoot,adapter,'processing')),[]);
});

test('separate original signed workers cannot overwrite one processing owner',async t=>{
  const f=await fixture(t),gate=join(f.directory,'go');
  const barrier=`const fs=await import('node:fs/promises');
    while(!(await fs.stat(${JSON.stringify(gate)}).then(()=>true,()=>false)))
      await new Promise(resolve=>setTimeout(resolve,5));`;
  const first=childClaim(f.options,'openclaw-signed',barrier),second=childClaim(f.options,'openclaw-signed',barrier);
  await Promise.all([first.ready,second.ready]);await writeFile(gate,'go');
  const results=await Promise.all([first.done,second.done]);
  assert.equal(results.filter(result=>result.claimed).length,1);
  const processing=join(f.options.queueRoot,'openclaw-signed','processing',f.item.actionId+'.json');
  assert.deepEqual(JSON.parse(await readFile(processing,'utf8')),f.item);
});

test('contradictory outer mission cannot route signed original authorization around its fence',async t=>{
  const f=await fixture(t),foreign='critical-1622-elastic-goal';
  const item={...f.item,missionId:foreign,payload:{...f.item.payload,missionId:foreign}};
  await writeFile(f.publication.path,JSON.stringify(item));
  let executions=0;
  const result=await processNextSignedOpenClawItem({...f.options,
    executeSignedOperation:async()=>{executions++;assert.fail('contradictory request executed');},
    inspectSignedOperation:async()=>assert.fail('contradictory request inspected')});
  assert.equal(result.processed,false);assert.equal(executions,0);
  assert.deepEqual(await readdir(join(f.options.queueRoot,'openclaw-signed','pending')),[]);
  assert.ok((await readdir(join(f.options.queueRoot,'openclaw-signed','failed'))).some(name=>name.endsWith('.bin')));
});

for(const missionId of originalMissions) test('canonical publisher and real Ed25519 verifier retain current execution for '+missionId,async t=>{
  const f=await fixture(t,missionId,{withGrant:true});let verified=0;
  if(missionId!==legacyMissionOwner(missionId))
    await assert.rejects(readFile(join(f.options.root,legacyMissionOwner(missionId)+'.state.json')),{code:'ENOENT'});
  const result=await processNextSignedOpenClawItem({...f.options,
    executeSignedOperation:async(payload,claim)=>{
      const actual=verifyOpenClawGitHubAuthorization(payload.authorization,f.publicKeyPem);
      assert.equal(actual.finalVerdict,'STEPHANOS_AUTHORIZATION_VERIFIED',actual.blockers.join(';'));
      assert.equal(actual.claims.missionId,missionId);
      assert.equal(claim.pickupProof.state,'ORIGINAL_ACTION_PROCESSING_CLAIM_PROVEN');
      assert.deepEqual(JSON.parse(await readFile(claim.processingPath)),f.item);
      verified++;
      // No Git, process, provider or runtime adapter is invoked by this fixture.
      return {success:true,resultId:'verified-current-action',changedFiles:[],commandOutputHash:'a'.repeat(64)};
    },
    inspectSignedOperation:async()=>({worktreePath:f.created.state.git.worktreePath,clean:true})});
  assert.equal(verified,1);
  assert.equal(result.processed,true);
  assert.equal(result.result.execution.success,true,JSON.stringify(result.result));
  assert.equal((await readMissionRecord(missionId,f.options)).state.git.worktreeReady,true);
});

test('a current action with a corrupted real signature cannot report unsigned execution success',async t=>{
  const f=await fixture(t,original,{withGrant:true});let verified=0,rejected=0;
  const item=structuredClone(f.item);item.payload.authorization.signature=Buffer.alloc(64).toString('base64');
  await writeFile(f.publication.path,JSON.stringify(item));
  const result=await processNextSignedOpenClawItem({...f.options,
    executeSignedOperation:async payload=>{
      const actual=verifyOpenClawGitHubAuthorization(payload.authorization,f.publicKeyPem);
      if(actual.finalVerdict!=='STEPHANOS_AUTHORIZATION_VERIFIED'){
        rejected++;return {success:false,error:'TEST_SIGNATURE_REFUSED',changedFiles:[]};
      }
      verified++;assert.fail('corrupted signature reached successful execution');
    },inspectSignedOperation:async()=>assert.fail('invalid signature reached inspection')});
  assert.equal(rejected,1);assert.equal(verified,0);
  assert.equal(result.result.execution.success,false);
});

function childRevision(f,gate) {
  const store=new URL('./missionOrchestratorStore.js',import.meta.url).href;
  const source=`import {appendMissionEvent} from ${JSON.stringify(store)};
    import {existsSync} from 'node:fs';
    const p=JSON.parse(process.argv[1]);
    const result=await appendMissionEvent(p.missionId,{eventId:'concurrent-worktree-ready',eventType:'WORKTREE_READY',
      worktreePath:p.worktreePath,clean:true,receipt:{receiptId:'race-worktree-proof',requirement:'isolated worktree',
      source:'test',evidenceType:'command-output',verified:true,exitCode:0}},
      {...p.options,assertResultCustody:()=>{
        process.stdout.write('LOCKED\\n');
        const barrier=new Int32Array(new SharedArrayBuffer(4));
        while(!existsSync(p.gate))Atomics.wait(barrier,0,0,10);
      }});
    process.stdout.write(JSON.stringify({revision:result.state.revision})+'\\n');`;
  const env={...process.env};delete env.NODE_TEST_CONTEXT;
  const options={root:f.options.root,snapshotRoot:f.options.snapshotRoot};
  const child=spawn(process.execPath,['--input-type=module','-e',source,JSON.stringify({missionId:f.created.state.missionId,
    worktreePath:f.created.state.git.worktreePath,options,gate})],{env,windowsHide:true,shell:false,stdio:['ignore','pipe','pipe']});
  let output='',error='',lockedResolve;
  const locked=new Promise(resolve=>{lockedResolve=resolve;});
  child.stdout.on('data',bytes=>{output+=bytes;if(output.includes('LOCKED\n'))lockedResolve();});
  child.stderr.on('data',bytes=>{error+=bytes;});
  const done=new Promise((resolve,reject)=>{
    child.once('error',reject);
    child.once('close',code=>code===0?resolve(JSON.parse(output.trim().split('\n').at(-1))):reject(new Error(error)));
  });
  return {locked,done};
}

async function childPublication(f,gate) {
  const publisher=new URL('./missionOrchestratorWorkerService.js',import.meta.url).href;
  const store=new URL('./missionOrchestratorStore.js',import.meta.url).href;
  const keyPath=join(f.directory,'disposable-test-signing-key.pem');
  await writeFile(keyPath,f.options.privateKeyPem,{flag:'wx'});
  const {privateKeyPem,...options}=f.options;options.privateKeyPath=keyPath;
  const source=`import {publishMissionWorkerAction} from ${JSON.stringify(publisher)};
    import {readMissionRecord} from ${JSON.stringify(store)};
    import {stat} from 'node:fs/promises';
    const p=JSON.parse(process.argv[1]);process.stdout.write('READY\\n');
    while(!(await stat(p.gate).then(()=>true,()=>false)))await new Promise(resolve=>setTimeout(resolve,5));
    const record=await readMissionRecord(p.missionId,p.options);
    const result=await publishMissionWorkerAction(record.state,p.options);
    process.stdout.write(JSON.stringify({published:result.published,reason:result.reason})+'\\n');`;
  const env={...process.env};delete env.NODE_TEST_CONTEXT;
  const child=spawn(process.execPath,['--input-type=module','-e',source,JSON.stringify({options,missionId:f.created.state.missionId,gate})],
    {env,windowsHide:true,shell:false,stdio:['ignore','pipe','pipe']});
  let output='',error='',readyResolve;const ready=new Promise(resolve=>{readyResolve=resolve;});
  child.stdout.on('data',bytes=>{output+=bytes;if(output.includes('READY\n'))readyResolve();});
  child.stderr.on('data',bytes=>{error+=bytes;});
  const done=new Promise((resolve,reject)=>{
    child.once('error',reject);
    child.once('close',code=>code===0?resolve(JSON.parse(output.trim().split('\n').at(-1))):reject(new Error(error)));
  });
  return {ready,done};
}

for(const missionId of [original,'critical-2002-elastic-goal-retry']) {
  test('separate canonical publisher and signed claimant preserve one processing owner for '+missionId,async t=>{
    const f=await fixture(t,missionId,{withGrant:true});const gate=join(f.directory,'release-publisher-and-claim');
    let release,entered;const locked=new Promise(resolve=>{entered=resolve;});
    const holder=runWithMissionStatePrecondition(missionId,{},async()=>{entered();await new Promise(resolve=>{release=resolve;});},f.options);
    await locked;
    const publication=await childPublication(f,gate);
    const barrier=`const fs=await import('node:fs/promises');while(!(await fs.stat(${JSON.stringify(gate)}).then(()=>true,()=>false)))await new Promise(resolve=>setTimeout(resolve,5));`;
    const claim=childClaim(f.options,'openclaw-signed',barrier);
    await Promise.all([publication.ready,claim.ready]);await writeFile(gate,'go');
    try{
      assert.equal(await Promise.race([Promise.all([publication.done,claim.done]).then(()=>true),pause(100).then(()=>false)]),false);
      assert.deepEqual(await readdir(join(f.options.queueRoot,'openclaw-signed','processing')),[]);
    }finally{release();await holder;}
    await publication.done;assert.deepEqual(await claim.done,{claimed:true});
    const processing=join(f.options.queueRoot,'openclaw-signed','processing',f.item.actionId+'.json');
    assert.deepEqual(JSON.parse(await readFile(processing)),f.item);
    const {actionGrant,...pollOptions}=f.options;
    if(await readFile(f.publication.path).then(()=>true,()=>false))
      await assert.rejects(claimNextMissionWorkerItem('openclaw-signed',f.options),/MISSION_WORKER_PROCESSING_CLAIM_ALREADY_PRESENT/);
    assert.equal(await claimNextMissionWorkerItem('openclaw-signed',pollOptions),null);
    assert.deepEqual(JSON.parse(await readFile(processing)),f.item);
  });

  test('actual canonical revision commit wins the original-lock race before signed pickup for '+missionId,async t=>{
    const f=await fixture(t,missionId,{withGrant:true});const gate=join(f.directory,'release-revision');
    const revision=childRevision(f,gate);await revision.locked;
    const claim=childClaim(f.options);await claim.ready;
    try{
      assert.equal(await Promise.race([claim.done.then(()=>true),pause(100).then(()=>false)]),false);
      assert.deepEqual(await readdir(join(f.options.queueRoot,'openclaw-signed','processing')),[]);
    }finally{await writeFile(gate,'release');}
    assert.equal((await revision.done).revision,f.created.state.revision+1);
    assert.deepEqual(await claim.done,{claimed:false,error:'MISSION_WORKER_ORIGINAL_ACTION_STATE_CHANGED'});
    assert.equal((await readMissionRecord(missionId,f.options)).state.revision,f.created.state.revision+1);
    assert.deepEqual(JSON.parse(await readFile(f.publication.path)),f.item);
  });

  test('canonical selected grant mutation across an awaited lock read never claims '+missionId,async t=>{
    const f=await fixture(t,missionId,{withGrant:true});let release,entered;
    const locked=new Promise(resolve=>{entered=resolve;});
    const holder=runWithMissionStatePrecondition(missionId,{},async()=>{entered();await new Promise(resolve=>{release=resolve;});},f.options);
    await locked;
    const claim=claimNextMissionWorkerItem('openclaw-signed',f.options);
    const refused=assert.rejects(claim,/MISSION_WORKER_ORIGINAL_ACTION_GRANT_CHANGED/);
    const replacement=createExactWorkerActionGrant({observedAtUtc:new Date().toISOString(),
      criticalBacklog:{activeMission:{...f.created.state,providerRouteIntent:'OPENCLAW_ONLY'}}},f.options.sourceRevision);
    assert.ok(replacement);Object.assign(f.options.actionGrant,replacement);
    release();await holder;await refused;
    assert.deepEqual(await readdir(join(f.options.queueRoot,'openclaw-signed','processing')),[]);
    assert.deepEqual(JSON.parse(await readFile(f.publication.path)),f.item);
  });
}

test('post-rename original proof rechecks the canonical selected grant before returning a signed claim',async t=>{
  const f=await fixture(t,original,{withGrant:true});let checks=0;const diagnostics=[];
  const replacement=createExactWorkerActionGrant({observedAtUtc:new Date().toISOString(),
    criticalBacklog:{activeMission:{...f.created.state,providerRouteIntent:'OPENCLAW_ONLY'}}},f.options.sourceRevision);
  const claim=await claimNextMissionWorkerItem('openclaw-signed',{...f.options,
    onPendingQueueDiagnostic:d=>diagnostics.push(d),assertClaimCustody:()=>{
      if(++checks===2)Object.assign(f.options.actionGrant,replacement);
    }});
  assert.equal(claim,null);assert.equal(checks,2);
  assert.equal(diagnostics.at(-1).reason,'MISSION_WORKER_ORIGINAL_ACTION_GRANT_CHANGED');
  assert.deepEqual(await readdir(join(f.options.queueRoot,'openclaw-signed','processing')),[]);
  assert.deepEqual(JSON.parse(await readFile(f.publication.path)),f.item);
});

async function handoffFixture(t,missionId) {
  const directory=await mkdtemp(join(tmpdir(),'original-handoff-fence-'));
  const physical=await realpath(directory);t.after(()=>removeOwnedFixture(directory,physical));
  const options={root:join(directory,'missions'),snapshotRoot:join(directory,'snapshots'),queueRoot:join(directory,'queue'),
    sharedWorkspaceRoot:join(directory,'workspace'),repoRoot:join(directory,'repo'),env:{},now:new Date(),sourceRevision:'a'.repeat(40)};
  await mkdir(options.repoRoot,{recursive:true});
  const created=await createMissionRecord({missionId,operatorIntent:'Preserve the exact original source claim.',
    intendedOutcome:'A current canonical grant can claim once; changed custody cannot publish running.',
    missionKind:'implementation',repository:'Cheekyfellastef/stephan-os',repositoryRoot:options.repoRoot,
    branch:'openclaw/original-handoff-test',worktreePath:join(directory,'worktree'),allowedFiles:['shared/agents/claim-fence.mjs'],
    requiredTests:['node --test shared/agents/claim-fence.test.mjs'],requiredEvidence:['focused source test']},options);
  const ready=await appendMissionEvent(missionId,{eventId:'original-worktree-ready',eventType:'WORKTREE_READY',
    worktreePath:created.state.git.worktreePath,clean:true,receipt:{receiptId:'original-worktree-test-proof',
      requirement:'isolated worktree',source:'test',evidenceType:'command-output',verified:true,exitCode:0}},options);
  const grant=receiptId=>{
    const candidate={route:'FOUNDRY_FORGE',adapter:'foundry-forge',workerId:'stephanos-forge-lifeboat-local',
      receiptId,proofRefs:[forgeLifeboatProofRef(options.sourceRevision)]};
    const receipt={schemaVersion:BUILD_LANE_CAPACITY_RECEIPT_SCHEMA,route:candidate.route,workerId:candidate.workerId,
      receiptId,proofRefs:candidate.proofRefs,repository:ready.state.repository,state:'READY',
      supportedOperations:['SOURCE_CONSTRUCTION','FOCUSED_TESTS'],supportedTaskClasses:['FOCUSED_REPAIR','MULTI_MODULE_IMPLEMENTATION'],
      observedAtUtc:new Date(options.now.getTime()-1000).toISOString(),expiresAtUtc:new Date(options.now.getTime()+300000).toISOString(),
      queueDepth:0,p95StartLatencySeconds:3,authorityReceiptIds:[forgeLifeboatAuthorityReceiptId(options.sourceRevision)]};
    const result=createExactWorkerActionGrant({observedAtUtc:options.now.toISOString(),criticalBacklog:{activeMission:ready.state}},
      options.sourceRevision,{nowUtc:options.now.toISOString(),sourceHead:options.sourceRevision,forgeLaneReceipt:receipt},()=>[candidate]);
    assert.ok(result,'the canonical capacity factory must admit this exact fixture');return result;
  };
  options.actionGrant=structuredClone(grant('original-claim-capacity'));
  const publication=await publishMissionWorkerAction(ready.state,options);
  assert.equal(publication.published,true,JSON.stringify(publication));
  const pendingBytes=await readFile(publication.path);
  return {directory,options,created,state:ready.state,grant,publication,pendingBytes};
}

for(const missionId of [original,'critical-2002-elastic-goal-retry']) {
  test('current canonical original-domain handoff proves running only after pickup for '+missionId,async t=>{
    const f=await handoffFixture(t,missionId);
    if(missionId!==legacyMissionOwner(missionId))
      await assert.rejects(readFile(join(f.options.root,legacyMissionOwner(missionId)+'.state.json')),{code:'ENOENT'});
    const claim=await claimNextMissionWorkerItem('foundry-forge',f.options);
    assert.ok(claim);assert.equal(claim.pickupProof.state,'PROCESSING_CLAIM_PROVEN');
    assert.deepEqual(await readFile(claim.processingPath),f.pendingBytes);
    const state=(await readMissionRecord(missionId,f.options)).state;
    assert.equal(state.revision,f.state.revision+1);assert.equal(state.dispatch.status,'running');
  });
  test('actual pickup event commit refuses a canonical grant changed at its final custody guard for '+missionId,async t=>{
    const f=await handoffFixture(t,missionId);let checks=0;const diagnostics=[];
    const replacement=f.grant('new-original-claim-capacity');
    const claim=await claimNextMissionWorkerItem('foundry-forge',{...f.options,
      onPendingQueueDiagnostic:d=>diagnostics.push(d),assertClaimCustody:()=>{
        if(++checks===3)Object.assign(f.options.actionGrant,replacement);
      }});
    assert.equal(claim,null);assert.equal(checks,3);
    assert.equal(diagnostics.at(-1).reason,'MISSION_WORKER_ORIGINAL_ACTION_GRANT_CHANGED');
    assert.equal(diagnostics.at(-1).recoveryDisposition,'ORIGINAL_PROCESSING_RETAINED');
    const processing = join(f.options.queueRoot,'foundry-forge','processing',basename(f.publication.path));
    assert.deepEqual(await readFile(processing),f.pendingBytes);
    await assert.rejects(readFile(f.publication.path),{code:'ENOENT'});
    assert.equal((await readMissionRecord(missionId,f.options)).state.revision,f.state.revision);
  });
}

for (const [missionId, operation] of [[original, 'create-worktree'],
  ['critical-1418-universal-chat-bootstrap', 'create-worktree']]) {
  test('actual signed executor refuses a cancelled original assignment before reserving or writing: ' + missionId, async t => {
    const f = await fixture(t, missionId);
    assert.equal(f.item.payload.authorization.claims.operation, operation);
    await appendMissionEvent(missionId, { eventId: 'fixture-operator-cancel', eventType: 'MISSION_CANCELLED' }, f.options);
    const request = join(f.directory, 'write-request.json');
    const publicKey = join(f.directory, 'proof-public.pem');
    const receipts = join(f.directory, 'signed-write-receipts');
    const auth = issueOpenClawGitHubAuthorization({ ...f.item.payload.authorization.claims,
      repositoryRoot: join(f.directory, 'not-a-repository'),
      worktreePath: join(f.directory, 'not-a-worktree') }, f.options.privateKeyPem);
    assert.equal(auth.finalVerdict, 'STEPHANOS_AUTHORIZATION_ISSUED');
    await writeFile(request, JSON.stringify({ ...f.item.payload, authorization: auth }));
    await writeFile(publicKey, f.publicKeyPem);
    const script = new URL('../../scripts/openclaw-github-operator.mjs', import.meta.url);
    const child = spawn(process.execPath, [fileURLToPath(script), request], {
      env: {...process.env, STEPHANOS_MISSION_ORCHESTRATOR_DIR: f.options.root,
        STEPHANOS_GITHUB_AUTH_PUBLIC_KEY_PATH: publicKey, STEPHANOS_GITHUB_AUTH_RECEIPT_DIR: receipts},
      windowsHide: true, shell: false, stdio: ['ignore','pipe','pipe'],
    });
    let stdout = '', stderr = '';
    child.stdout.on('data', part => { stdout += part; });
    child.stderr.on('data', part => { stderr += part; });
    const code = await new Promise((resolve,reject) => { child.once('error', reject); child.once('close', resolve); });
    assert.equal(code, 1, stderr);
    assert.deepEqual(JSON.parse(stdout), { finalVerdict: 'BLOCKED', message: 'ORIGINAL_MISSION_WRITE_NOT_ACTIVE' });
    assert.equal(existsSync(receipts), false);
    assert.equal(existsSync(join(f.options.root, missionId + '.lock')), false);
  });
}

test('in-flight original write and cancellation share one lock, then later writes refuse', async t => {
  const f = await fixture(t);
  let entered, release;
  const started = new Promise(resolve => { entered = resolve; });
  const wait = new Promise(resolve => { release = resolve; });
  const write = runWithOriginalMissionWriteFence(original, async () => {
    entered();
    await wait;
    return 'completed before cancellation';
  }, f.options);
  await started;
  let cancelled = false;
  const cancel = appendMissionEvent(original, { eventId: 'fixture-sequential-cancel', eventType: 'MISSION_CANCELLED' }, f.options)
    .then(result => { cancelled = true; return result; });
  try {
    await pause(80);
    assert.equal(cancelled, false);
  } finally { release(); }
  assert.equal(await write, 'completed before cancellation');
  assert.equal((await cancel).state.currentPhase, 'CANCELLED');
  await assert.rejects(runWithOriginalMissionWriteFence(original, () => assert.fail('stale writer ran'), f.options),
    { message: 'ORIGINAL_MISSION_WRITE_NOT_ACTIVE' });
  assert.equal(await runWithOriginalMissionWriteFence('unrelated-mission-789', () => 'unaffected', f.options), 'unaffected');
});
