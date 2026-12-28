import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { collect, eligible, quiet, expand, seed } from './dreamBubble.mjs';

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
  opts.generate = () => assert.fail();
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
test('revoked capacity aborts an ongoing request without saving a concept',async t=>{
  const opts = await setup(t);
  let first=true;
  const verdict = await collect({...opts,check:async()=>{if(first){first=false;return warm()}return null},
    generate:(_,signal)=>new Promise(resolve=>signal.addEventListener('abort',()=>resolve(seed(2))))});
  assert.equal(verdict,'interrupted');
  const db = new DatabaseSync(opts.file,{readOnly:true});
  assert.equal(db.prepare('SELECT count(record) AS n FROM ideas').get().n,0);
  db.close();
});
test('warm inference is loopback only, terminal, bounded and inert',async t=>{
  const opts=await setup(t);
  const generate=(prompt,signal)=>expand(prompt,signal,async(url,init)=>{
    assert.equal(url,'http://127.0.0.1:11434/api/chat');
    assert.equal(init.redirect,'error');
    assert.equal(JSON.parse(init.body).model,'llama3.2:3b');
    return new Response(JSON.stringify({done:true,message:{content:JSON.stringify(seed(5))}}));
  });
  assert.match(await collect({...opts,check:warm,generate}),/saved .* llama3.2:3b/);
  await assert.rejects(expand('test',opts.signal,async()=>new Response('{"done":false}')));
  await assert.rejects(expand('test',opts.signal,async()=>new Response('{"done":true,"message":{"content":"{}"}}')));
});
