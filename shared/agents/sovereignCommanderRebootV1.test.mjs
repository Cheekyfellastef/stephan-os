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
  assert.equal((await requestRebootOnce(grant.requestId,owner)).blocker,'REBOOT_QUIESCENCE_UNPROVEN');
  assert.equal((await requestRebootOnce(grant.requestId,owner)).blocker,'CLAIM_UNPROVEN');
});
test('only a newer boot with verified unattended return qualifies, never worker pickup',()=>{
  const after={...sample(now-8000,now-2000),noLogonSinceBootVerified:true,correlatedReturnVerified:true};
  assert.deepEqual(verifyReturn(sample(),after,now),{state:'RETURN_VERIFIED',forgePickupProven:false});
  for(const delta of [{...sample()},{correlatedReturnVerified:false},{noLogonSinceBootVerified:false},
      {machineHash:'f'.repeat(64)},{requestId:'other-reboot-001'},{noInteractiveSessions:false}])
    assert.equal(verifyReturn(sample(),{...after,...delta},now).state,'BLOCKED');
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
    assert.equal(verifyReturn(sample(), after, now).state, 'BLOCKED');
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
  return {writes,state,installer:windowsBootInstaller({withExclusiveBootJournal:(_,run)=>run(journal)})};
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
