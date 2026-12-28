import { createHash } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkNativeInventory, windowsBootInstaller, services, preflightReboot, requestRebootOnce, verifyReturn, commissionPrelogin, matchesNativeBoot } from './sovereignCommanderRebootV1.mjs';

const now = Date.now();
const identity = { requestId:'test-reboot-0001', machineHash:'a'.repeat(64),
  taskSetHash:'b'.repeat(64), sourceHead:'c'.repeat(40) };
const grant = { ...identity, action:'REBOOT_BATTLE_BRIDGE_ONCE', bootMs:now-600000,
  authenticatedOwner:true, oneUse:true, issuedMs:now-15000, expiresMs:now+30000 };
function sample(bootMs = grant.bootMs, observedMs = now-10000) {
  return { ...identity, bootMs, observedMs, protectedMainMatched:true, normalTokenVerified:true,
    canonicalTasksVerified:true, commandRoundTripVerified:true, serviceOwnershipVerified:true,
    remoteRecoveryIndependent:true, noInteractiveSessions:true, sessionInventoryComplete:true,
    workSettled:true, writeLeasesClear:true, gamingIdleVerified:true, updatesIdle:true,
    powerStable:true, restartInhibited:false, services:services.map(id=>({
      ...identity,id,bootMs,observedMs,healthy:true,sessionId:0,ownerVerified:true })) };
}
test('complete synthetic evidence is eligible only',()=>{
  assert.deepEqual(preflightReboot(grant,sample(),now),{state:'ELIGIBLE'});
});
for (const key of Object.keys(sample())) test('requires '+key,()=>{
  const s = sample(); delete s[key];
  assert.equal(preflightReboot(grant,s,now).state,'BLOCKED');
});
for (const key of Object.keys(grant)) test('binds grant '+key,()=>{
  const g = {...grant}; delete g[key];
  assert.equal(preflightReboot(g,sample(),now).state,'BLOCKED');
});
test('expired, future, transferred or reusable authorizations fail',()=>{
  for (const change of [{expiresMs:now},{issuedMs:now+1},{expiresMs:now+600000},
      {bootMs:1},{oneUse:false},{machineHash:'e'.repeat(64)},{action:'OTHER'}])
    assert.equal(preflightReboot({...grant,...change},sample(),now).state,'BLOCKED');
});
test('no repeated or stale witness can stand in for a service',()=>{
  for(const delta of [{id:services[1]},{sessionId:1},{observedMs:now+1},{observedMs:now-31000},
      {bootMs:1},{sourceHead:'d'.repeat(40)},{healthy:false},{ownerVerified:false}]){
    const s=sample(); Object.assign(s.services[0],delta);
    assert.equal(preflightReboot(grant,s,now).state,'BLOCKED');
  }
});
test('denies absent owner and uncertain consumption without reaching Windows', async()=>{
  assert.equal((await requestRebootOnce(grant.requestId)).state,'BLOCKED');
  const owner = {withExclusiveRebootCustody:(_,run)=>run({readAuthenticatedGrant:()=>grant,
    readLiveSnapshot:()=>sample(), consumeAndPersistOnce:()=>{throw Error('lost reply');}})};
  assert.deepEqual(await requestRebootOnce(grant.requestId,owner),{state:'UNKNOWN',retryAllowed:false});
});
test('last-minute work and replay are blocked before OS dispatch',async()=>{
  let used=false;
  const owner={withExclusiveRebootCustody:(_,run)=>{
    let reads=0;
    return run({readAuthenticatedGrant:()=>grant,readLiveSnapshot:()=>({...sample(),workSettled:++reads===1}),
      consumeAndPersistOnce:()=>{if(used)return false; used=true; return true;}});
  }};
  assert.deepEqual(await requestRebootOnce(grant.requestId,owner),{
    state:'BLOCKED',blocker:'REBOOT_QUIESCENCE_UNPROVEN',consumed:true,osAttempted:false,retryAllowed:false
  });
  assert.equal((await requestRebootOnce(grant.requestId,owner)).blocker,'CLAIM_UNPROVEN');
});
function accepted() {
  const digest = x => createHash('sha256').update(JSON.stringify(x)).digest('hex');
  return {grant,consumedMs:now-10500,terminal:{...identity,state:'RESTART_REQUESTED',
    grantDigest:digest(grant),snapshotDigest:digest(sample()),bootMs:grant.bootMs,consumed:true,osAttempted:true,retryAllowed:false,invokedMs:now-9000}};
}
test('unrelated subsequent boot cannot settle a refused or unproven reboot',()=>{
  const after={...sample(now-8000,now-2000),noLogonSinceBootVerified:true,correlatedReturnVerified:true};
  const good=accepted();
  for(const record of [undefined,{}, {...good,grant:{...grant,oneUse:false}},
      {...good,consumedMs:now-5000}, {...good,consumedMs:grant.issuedMs-1},
      ...[{state:'BLOCKED'},{state:'UNKNOWN'},{grantDigest:''},{snapshotDigest:''},{osAttempted:false},{consumed:false},
        {retryAllowed:true},{requestId:'other-reboot-001'},{bootMs:1},{invokedMs:now-1000},
        {invokedMs:now-11000},{taskSetHash:'a'.repeat(64)}].map(delta=>({
          ...good,terminal:{...good.terminal,...delta}}))])
    assert.notEqual(verifyReturn(sample(),after,now,record).state,'RETURN_VERIFIED');
  for (const k of ['workSettled','noInteractiveSessions','updatesIdle','gamingIdleVerified','powerStable'])
    assert.equal(verifyReturn({...sample(),[k]:false},after,now,good).state,'BLOCKED');
});
test('only a newer boot with verified unattended return qualifies, never worker pickup',()=>{
  const after={...sample(now-8000,now-2000),noLogonSinceBootVerified:true,correlatedReturnVerified:true};
  assert.deepEqual(verifyReturn(sample(),after,now,accepted()),{state:'RETURN_VERIFIED',forgePickupProven:false});
  for(const delta of [{...sample()},{correlatedReturnVerified:false},{noLogonSinceBootVerified:false},
      {machineHash:'f'.repeat(64)},{requestId:'other-reboot-001'},{noInteractiveSessions:false}])
    assert.equal(verifyReturn(sample(),{...after,...delta},now,accepted()).state,'BLOCKED');
});

function fixture(overrides={}) {
  const writes=[];
  const tx={ verifyApprovedSourceAndOwner:()=>true,verifyLimitedBatchToken:()=>true,
    verifyExistingOwnersIdle:()=>true,backupCanonicalTasks:()=>true,
    applyCanonicalBootTrigger:id=>{writes.push(id);return true;},
    verifyPreservedActionAndTriggers:()=>true,verifyIndependentConnection:()=>true,
    restoreAndVerifyOriginals:()=>{writes.push('restore');return true;},
    commitOnce:()=>{writes.push('commit');return true;},...overrides};
  return {writes, withBootTransaction:(_,run)=>run(tx)};
}
test('no migration with elevated token, busy service or missing backup',async()=>{
  for(const key of ['verifyApprovedSourceAndOwner','verifyLimitedBatchToken','verifyExistingOwnersIdle','backupCanonicalTasks']){
    const owner=fixture({[key]:()=>false});
    assert.equal((await commissionPrelogin(identity.sourceHead,owner)).state,'BLOCKED');
    assert.deepEqual(owner.writes,[]);
  }
});
test('partial writes or lost connection restore originals',async()=>{
  for(const check of ['applyCanonicalBootTrigger','verifyPreservedActionAndTriggers','verifyIndependentConnection']){
    const owner=fixture({[check]:()=>false});
    assert.equal((await commissionPrelogin(identity.sourceHead,owner)).blocker,'BOOT_MIGRATION_ROLLED_BACK');
    assert.equal(owner.writes.at(-1),'restore');
    assert.ok(!owner.writes.includes('commit'));
  }
});
test('uncertain restore or commit never authorizes replay',async()=>{
  for(const owner of [fixture({verifyIndependentConnection:()=>false,restoreAndVerifyOriginals:()=>false}),
      fixture({commitOnce:()=>{throw Error('timeout');}})])
    assert.deepEqual(await commissionPrelogin(identity.sourceHead,owner),{state:'UNKNOWN',retryAllowed:false});
});
test('six fixed services, task registration cannot prove prelogin start',async()=>{
  const owner=fixture();
  assert.deepEqual(await commissionPrelogin(identity.sourceHead,owner),
    {state:'TASKS_CONFIGURED',preloginExecutionProven:false,rebootAllowed:false});
  assert.deepEqual(owner.writes,[...services,'commit']);
});
test('existing native witness binds the host, boot, checkout and freshness',()=>{
  const w={schemaVersion:'stephanos.windows-boot-witness.v1',machineHash:identity.machineHash,
    bootStartedAtUtc:new Date(grant.bootMs).toISOString(),observedAtUtc:new Date(now-1).toISOString()};
  assert.equal(matchesNativeBoot(grant,w,identity.sourceHead,now),true);
  assert.equal(matchesNativeBoot(grant,w,'e'.repeat(40),now),false);
  for(const change of [{machineHash:'0'.repeat(64)},{bootStartedAtUtc:w.observedAtUtc},
    {observedAtUtc:new Date(now-16000).toISOString()},{observedAtUtc:new Date(now+1).toISOString()}])
    assert.equal(matchesNativeBoot(grant,{...w,...change},identity.sourceHead,now),false);
});

for (const change of [{machineHash:'f'.repeat(64)}, {requestId:'wrong-request-01'}]) {
  test('rejects mismatched service ' + Object.keys(change)[0], () => {
    const s = sample();
    Object.assign(s.services[0], change);
    assert.equal(preflightReboot(grant, s, now).state, 'BLOCKED');
    const after = {...sample(now-8000, now-2000), noLogonSinceBootVerified:true,
      correlatedReturnVerified:true};
    Object.assign(after.services[0], change);
    assert.equal(verifyReturn(sample(), after, now,accepted()).state, 'BLOCKED');
  });
}

function journalFixture(failure) {
  const original='1'.repeat(64), candidate='2'.repeat(64);
  const state=new Map(services.map(id=>[id,original]));
  const writes=[];
  let saved=false;
  const journal={
    verifyApprovedSourceAndOwner:()=>true,verifyLimitedBatchToken:()=>true,
    verifyExistingOwnersIdle:()=>true,verifyIndependentConnection:()=>true,
    stageCanonicalTask:slot=>({slot,original,candidate,migrationHold:failure==='hold'?'held':'',
      limitedPrincipal:true,preservedActionAndTriggers:true}),
    persistAndVerifyBackups:()=>saved=true,readTaskDigest:id=>state.get(id),
    replaceIfCurrent(id,from,to){
      assert.equal(saved,true);
      if(state.get(id)!==from)return false;
      writes.push(id);state.set(id,to);
      if(writes.length===3 && failure){
        if(failure==='foreign')state.set(id,'f'.repeat(64));
        throw Error('lost acknowledgement');
      }
      return true;
    },commitOnce:()=>true,
  };
  return {writes,state,journal,installer:windowsBootInstaller({withExclusiveBootJournal:(_,run)=>run(journal)})};
}
test('journal applies all six tasks only after backup',async()=>{
  const f=journalFixture();
  assert.equal((await commissionPrelogin(identity.sourceHead,f.installer)).state,'TASKS_CONFIGURED');
  assert.deepEqual(f.writes,services);
});
test('a migration hold stops the batch before writes',async()=>{
  const f=journalFixture('hold');
  assert.equal((await commissionPrelogin(identity.sourceHead,f.installer)).state,'BLOCKED');
  assert.deepEqual(f.writes,[]);
});
test('lost acknowledgement restores in reverse order',async()=>{
  const f=journalFixture('lost');
  assert.equal((await commissionPrelogin(identity.sourceHead,f.installer)).blocker,'BOOT_MIGRATION_ROLLED_BACK');
  const first=services.slice(0,3);
  assert.deepEqual(f.writes,[...first,...first.reverse()]);
});
test('foreign changes survive rollback and block replay',async()=>{
  const f=journalFixture('foreign');
  assert.equal((await commissionPrelogin(identity.sourceHead,f.installer)).state,'UNKNOWN');
  assert.equal(f.state.get(services[2]),'f'.repeat(64));
  assert.equal(f.state.get(services[0]),'1'.repeat(64));
});

test('native inventory matches six distinct services and never grants reboot',()=>{
  const head=identity.sourceHead;
  const r={schema:'stephanos.prelogin.inspection.v1', head, rebootAllowed:false,preloginProven:false,
    tasks:services.map(slot=>({slot,migrationHold:'',changeRequired:true}))};
  assert.deepEqual(checkNativeInventory(head,r),{state:'INSPECTED',holds:[],changes:services,rebootAllowed:false});
  for(const delta of [{head:'0'.repeat(40)},{tasks:r.tasks.slice(1)},{rebootAllowed:true},
      {tasks:r.tasks.map(()=>r.tasks[0])},{preloginProven:true}])
    assert.equal(checkNativeInventory(head,{...r,...delta}).state,'BLOCKED');
  r.tasks[0].migrationHold='OPENCLAW_WORKING_DIRECTORY_MIGRATION_REQUIRED';
  assert.deepEqual(checkNativeInventory(head,r).holds,['openclaw-gateway']);
});

test('boot journal suppresses commit if canonical task changes after postflight readback',async()=>{
  const f=journalFixture();
  let authorizationReads=0, commits=0;
  f.journal.verifyApprovedSourceAndOwner=()=>{
    if (++authorizationReads===services.length+2) f.state.set(services[0],'f'.repeat(64));
    return true;
  };
  f.journal.commitOnce=()=>{commits++;return true;};
  assert.deepEqual(await commissionPrelogin(identity.sourceHead,f.installer),{state:'UNKNOWN',retryAllowed:false});
  assert.equal(commits,0);
  assert.deepEqual(f.writes,services);
  assert.equal(f.state.get(services[0]),'f'.repeat(64));
});

test('boot journal receives all exact candidate digests at commit',async()=>{
  const f=journalFixture();
  let commits=0;
  f.journal.commitOnce=(head,expected)=>{
    commits++;
    assert.equal(head,identity.sourceHead);
    assert.deepEqual(Object.keys(expected),services);
    assert.equal(Object.isFrozen(expected),true);
    for (const id of services) assert.equal(expected[id],f.state.get(id));
    return true;
  };
  assert.equal((await commissionPrelogin(identity.sourceHead,f.installer)).state,'TASKS_CONFIGURED');
  assert.equal(commits,1);
});

import { nativeBootJournalOwner } from './sovereignCommanderRebootV1.mjs';
import { mkdtempSync, realpathSync, readFileSync, rmSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function stagedBoot(t) {
  const root=realpathSync.native(mkdtempSync(join(tmpdir(),'boot-journal-')));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const dir=join(root,'prelogin-v1');
  const original=id=>'<Task>'+id+'</Task>';
  const candidate=id=>'<Task>'+id+'-boot</Task>';
  const live=new Map(services.map(id=>[id,original(id)]));
  const writes=[];
  const lease={
    privateBackupRoot:root, verifyPrivateBackupRoot:p=>p===root,
    verifyApprovedSourceAndOwner:h=>h===identity.sourceHead,
    verifyLimitedBatchToken:()=>true,verifyExistingOwnersIdle:()=>true,
    verifyIndependentConnection:()=>true,exportCanonicalTask:id=>live.get(id),
    prepareCanonicalTask:slot=>({slot,originalXml:original(slot),candidateXml:candidate(slot),
      preservedActionAndTriggers:true,limitedPrincipal:true,migrationHold:''}),
    replaceCanonicalTaskIfCurrent(id,from,xml) {
      assert.equal(createHash('sha256').update(live.get(id)).digest('hex'),from);
      for (const key of services) assert.equal(readFileSync(join(dir,key+'.xml'),'utf8'),original(key));
      assert.equal(JSON.parse(readFileSync(join(dir,'prepared.json'))).head,identity.sourceHead);
      live.set(id,xml);writes.push(id);return true;
    },
    commitIfCurrent:(head,rows)=>head===identity.sourceHead && services.every(id=>
      rows[id]===createHash('sha256').update(live.get(id)).digest('hex'))
  };
  const owner=nativeBootJournalOwner({withExclusiveBootMaintenance:(_,run)=>run(lease)});
  const run=()=>commissionPrelogin(identity.sourceHead,windowsBootInstaller(owner));
  return {run,lease,dir,live,writes,original,candidate};
}
test('private journal saves six originals before write and refuses replay',async t=>{
  const f=stagedBoot(t);
  assert.deepEqual(await f.run(),{state:'TASKS_CONFIGURED',preloginExecutionProven:false,rebootAllowed:false});
  assert.deepEqual(f.writes,services);
  assert.ok(existsSync(join(f.dir,'committed.json')));
  for(const id of services) f.live.set(id,f.original(id));
  assert.equal((await f.run()).state,'UNKNOWN');
  assert.deepEqual(f.writes,services);
});
test('late scheduler error restores touched tasks in reverse using the original XML',async t=>{
  const f=stagedBoot(t),write=f.lease.replaceCanonicalTaskIfCurrent;
  f.lease.replaceCanonicalTaskIfCurrent=(...args)=>{
    write(...args);
    if(f.writes.length===3) throw Error('reply lost');
    return true;
  };
  assert.equal((await f.run()).blocker,'BOOT_MIGRATION_ROLLED_BACK');
  assert.deepEqual(f.writes,[...services.slice(0,3),...services.slice(0,3).reverse()]);
  assert.ok(existsSync(join(f.dir,'rolled-back.json')));
  for(const id of services) assert.equal(f.live.get(id),f.original(id));
});
for (const damaged of [services[0]+'.xml','prepared.json']) test('corrupt backup holds further writes: '+damaged,async t=>{
  const f=stagedBoot(t),write=f.lease.replaceCanonicalTaskIfCurrent;
  f.lease.replaceCanonicalTaskIfCurrent=(...args)=>{
    write(...args); writeFileSync(join(f.dir,damaged),'corrupt');return true;
  };
  assert.deepEqual(await f.run(),{state:'UNKNOWN',retryAllowed:false});
  assert.equal(f.writes.length,1);
  assert.equal(existsSync(join(f.dir,'committed.json')),false);
});
test('lost native commit receipt leaves originals and suppresses re-entry',async t=>{
  const f=stagedBoot(t);
  f.lease.commitIfCurrent=()=>{throw Error('uncertain');};
  assert.deepEqual(await f.run(),{state:'UNKNOWN',retryAllowed:false});
  assert.equal(existsSync(join(f.dir,'committed.json')),false);
  assert.equal(existsSync(join(f.dir,'rolled-back.json')),false);
  assert.deepEqual(f.writes,services);
});
for(const gate of ['verifyLimitedBatchToken','verifyExistingOwnersIdle','verifyApprovedSourceAndOwner',
  'verifyIndependentConnection','verifyPrivateBackupRoot']) test('private journal requires '+gate,async t=>{
  const f=stagedBoot(t);f.lease[gate]=()=>false;
  assert.equal((await f.run()).state,'BLOCKED');
  assert.equal(existsSync(f.dir),false);
  assert.deepEqual(f.writes,[]);
});
