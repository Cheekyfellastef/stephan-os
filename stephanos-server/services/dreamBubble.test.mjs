import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { collect, eligible, quiet, seed, readDreamCounts } from './dreamBubble.mjs';

const time = Date.parse('2026-12-28T12:01:00Z');
function snapshot(now=time) {
  return { schemaVersion:'stephanos.vr-resource-governor.v1', updatedAtUtc:new Date(now).toISOString(),
    active:false, phase:'NORMAL', localModelAllowed:true, prepareLeaseActive:false, overrideMode:'AUTO',
    nativeProbeCustodyHeld:false, dependencyObservationKnown:true, vramPressure:false,
    ollamaRuntimeHardBlocked:false, gpuAfter:{available:true,memoryFreeMiB:12000,utilizationGpuPercent:3},
    loadedModelsAfter:[], preferredModel:'llama3.2:3b', ollamaAvailable:true, ollamaLoadMode:'balanced' };
}
async function setup(t) {
  const dir = await mkdtemp(join(tmpdir(),'bubble-'));
  t.after(() => rm(dir,{recursive:true,force:true}));
  return {file:join(dir,'test.sqlite'),head:'a'.repeat(40),signal:new AbortController().signal,
    check:async()=>snapshot(),now:()=>time};
}
test('unknown, stale, forced, busy and gaming samples hold', () => {
  assert.ok(eligible(snapshot(),time));
  for (const change of [{active:true},{phase:'PREPARE'},{localModelAllowed:false},{prepareLeaseActive:true},
    {overrideMode:'FORCE_OFF'},{gpuAfter:null},{vramPressure:true},{dependencyObservationKnown:false}])
    assert.equal(eligible({...snapshot(),...change},time),false);
  for (const offset of [-1,31000]) assert.equal(eligible(snapshot(),time+offset),false);
  assert.equal(quiet([[10,20]],[[11,30]]),false);
  assert.equal(quiet([[10,20]],[[19,30]]),true);
});
test('restart, replay, hold and resume without waking a cold model',async t=>{
  const opts = await setup(t);

  assert.equal(await collect({...opts,check:async()=>null}),'held');
  assert.match(await collect(opts),/saved .* procedural/);
  assert.equal(await collect(opts),'already attempted');
  const later = time+1800000;
  assert.match(await collect({...opts,now:()=>later,check:async()=>snapshot(later)}),/saved/);
  const db = new DatabaseSync(opts.file,{readOnly:true});
  const records = db.prepare('SELECT record FROM ideas ORDER BY slot').all().map(r=>JSON.parse(r.record));
  db.close();
  assert.equal(records.length,2);
  assert.notEqual(records[0].interaction,records[1].interaction);
  assert.equal(records[1].status,'concept');
});
const warm = () => ({...snapshot(),loadedModelsAfter:['llama3.2:3b']});
test('losing capacity before commit leaves no concept',async t=>{
  const opts = await setup(t);
  let first=true;
  const verdict = await collect({...opts,check:async()=>{if(first){first=false;return warm()}return null}});
  assert.equal(verdict,'held');
  const db = new DatabaseSync(opts.file,{readOnly:true});
  assert.equal(db.prepare('SELECT count(record) AS n FROM ideas').get().n,0);
  db.close();
});
test('even a warm model inventory cannot trigger a network request',async t=>{
  const opts=await setup(t);
  t.mock.method(globalThis,'fetch',()=>assert.fail('no inference without residency custody'));
  assert.match(await collect({...opts,check:warm}),/saved .* procedural/);
  assert.equal(fetch.mock.callCount(),0);
});
test('enough distinct combinations for a full year of half-hour slots',()=>{
  const count = 366 * 48;
  assert.equal(new Set(Array.from({length:count},(_,i)=>seed(i).interaction)).size,count);
});
test('read-only journal proof binds counts to source without returning idea text',async t=>{
  const opts=await setup(t);
  await collect(opts);
  assert.deepEqual(readDreamCounts(opts.file,opts.head),{saved:1,matching:1,latest:time});
  assert.deepEqual(readDreamCounts(opts.file,'b'.repeat(40)),{saved:1,matching:0,latest:null});
});
