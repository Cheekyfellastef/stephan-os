import { generateDream, examples, MODEL, cylinderExamples, hasCylinderVocabulary } from './dreamLanguage.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { samplerCapacity, idleObservation, journalCounts, governorHold, sampleDelay, collect, eligible, quiet, seed, readDreamCounts } from './dreamBubble.mjs';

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
  assert.match(await collect(opts),/saved .* local-trigram-v1/);
  assert.equal(await collect(opts),'already attempted');
  const later = time+1800000;
  assert.match(await collect({...opts,now:()=>later,check:async()=>snapshot(later)}),/saved/);
  const db = new DatabaseSync(opts.file,{readOnly:true});
  const records = db.prepare('SELECT record FROM ideas ORDER BY slot').all().map(r=>JSON.parse(r.record));
  db.close();
  assert.equal(records.length,2);
  assert.equal(records[1].source,MODEL);
  assert.ok(!examples.includes(records[1].interaction));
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
  assert.match(await collect(opts),/saved .* local-trigram-v1/);
});
test('even a warm model inventory cannot trigger a network request',async t=>{
  const opts=await setup(t);
  t.mock.method(globalThis,'fetch',()=>assert.fail('no inference without residency custody'));
  assert.match(await collect({...opts,check:warm}),/saved .* local-trigram-v1/);
  assert.equal(fetch.mock.callCount(),0);
});
test('enough distinct combinations for a full year of half-hour slots',()=>{
  const count = 366 * 48;
  assert.equal(new Set(Array.from({length:count},(_,i)=>seed(i).interaction)).size,count);
});
test('read-only journal proof binds counts to source without returning idea text',async t=>{
  const opts=await setup(t);
  await collect(opts);
  assert.deepEqual(readDreamCounts(opts.file,opts.head),{saved:1,matching:1,latest:time,local:1,localMatching:1,total:1,totalLocal:1,lastLocal:time});
  assert.deepEqual(readDreamCounts(opts.file,'b'.repeat(40)),{saved:1,matching:0,latest:null,local:1,localMatching:0,total:1,totalLocal:1,lastLocal:time});
});

test('offline trigram sampling generates novel text and respects recent history',()=>{
  const seen = new Set();
  const triggers = new Set(cylinderExamples.map(sentence=>sentence.split(',')[0]));
  for (let slot=999100; slot<999600; slot++) {
    const idea = generateDream(slot,'orchard',seen);
    assert.ok(idea && !examples.includes(idea.interaction) && !seen.has(idea.interaction));
    assert.ok(hasCylinderVocabulary(idea.interaction));
    assert.ok(triggers.has(idea.interaction.split(',')[0]));
    seen.add(idea.interaction);
  }
});
test('procedural history is never counted as a local model save',async t=>{
  const opts=await setup(t);
  await collect(opts);
  const db = new DatabaseSync(opts.file);
  try { db.exec("UPDATE ideas SET record=json_set(record,'$.source','procedural')"); }
  finally { db.close(); }
  assert.deepEqual(readDreamCounts(opts.file,opts.head),{saved:1,matching:1,latest:time,local:0,localMatching:0,total:1,totalLocal:0,lastLocal:null});
});

test('sampling rotates through quiet gaps without accepting sustained CPU pressure',()=>{
  const windows = Array.from({length:53},(_,i)=>sampleDelay(i));
  assert.equal(new Set(windows).size,53);
  assert.ok(windows.every(x=>x>=0 && x<=52000));
  assert.equal(sampleDelay(53),0);
  const accepts = busyMs => windows.some(ms=>quiet([[0,0]],[[ms<busyMs?40:95,100]]));
  assert.ok(accepts(20000));
  assert.equal(accepts(60000),false);
});

test('held journal readback survives restart, revision change and more than 48 slots',async t=>{
  const opts=await setup(t);
  const dir=join(opts.file,'..');
  opts.file=join(dir,'spatial-dream-bubble-v1.sqlite');
  assert.equal((await journalCounts(dir,opts.head)).total,0);
  for (let i=0;i<51;i++){
    const now=()=>time+i*1800000;
    await collect({...opts,now,check:async()=>snapshot(now())});
    if (!i) assert.equal((await journalCounts(dir,opts.head)).total,1);
  }
  const counts=await journalCounts(dir,'c'.repeat(40));
  assert.equal(counts.total,51);
  assert.equal(counts.totalLocal,51);
  assert.equal(counts.saved,48);
  assert.equal(counts.matching,0);
  assert.equal(counts.lastLocal,time+50*1800000);
});
test('temporary native probe and active game remain blocked',()=>{
  for (const [change,reason] of [[{nativeProbeCustodyHeld:true},'PROBE'],[{active:true},'GAME'],[{dependencyObservationKnown:false},'DEPENDENCY']]){
    const g={...snapshot(Date.now()),...change};
    assert.equal(eligible(g),false);
    assert.equal(governorHold(g),reason);
  }
});

test('CPU admission requires fresh automatic game, headset and launch clearance',async t=>{
  const idle={schemaVersion:'stephanos.gaming-resource-admission-observation.v1',observedAtUtc:new Date(time).toISOString(),
    readOnly:true,signalActive:false,preparePending:false,overrideMode:'AUTO'};
  assert.ok(idleObservation(idle,time));
  for (const change of [{readOnly:false},{signalActive:true},{preparePending:true},{overrideMode:'FORCE_OFF'},
    {signalActive:undefined},{overrideMode:'FORCE_ON'},{schemaVersion:'wrong'}])
    assert.equal(idleObservation({...idle,...change},time),false);
  for(const offset of [-1,10000]) assert.equal(idleObservation(idle,time+offset),false);
  // An arbitrary receipt passed by a caller cannot substitute for the native probe.
  assert.equal(await collect({...await setup(t),check:async()=>idle}),'held');
});
test('CPU diagnostics retain the original busy limits',()=>{
  const stats={samples:0,quietSamples:0,minMean:100,minPeak:100};
  assert.equal(quiet([[0,0]],[[75,100]],stats),false);
  assert.equal(quiet([[0,0]],[[81,100]],stats),true);
  assert.deepEqual(stats,{samples:2,quietSamples:1,minMean:19,minPeak:19});
});

test('only the tiny CPU sampler can use a majority-free multicore window',()=>{
  const room=(...loads)=>samplerCapacity(loads.map(()=>[0,0]),loads.map(load=>[100-load,100]));
  assert.equal(room(29,28,28,31),'spare');
  assert.equal(room(49,49,49,49),'spare');
  assert.equal(room(50,50,50,50),false);
  assert.equal(room(75,10,10,10),false);
  assert.equal(room(30,30),false);
  assert.equal(room(10,10,10,10),'quiet');
  assert.equal(room(NaN,0,0,0),false);
});


test('cylinder corpus includes Earth orbit, workplace and possible destinations without depending on labels',()=>{
  const corpus=cylinderExamples.join('\n');
  for (const word of ['Earth','orbit','cylinder','factory','stargate','asteroid','Mars','Venus','Mercury','Europa','partner gate']) {
    assert.ok(corpus.includes(word),word);
  }
  assert.equal(hasCylinderVocabulary('When two shadows meet, a map appears.'),false);
  const first=generateDream(999100,'unrelated label');
  assert.ok(first && hasCylinderVocabulary(first.interaction));
  assert.ok(cylinderExamples.some(sentence=>sentence.split(',')[0]===first.interaction.split(',')[0]));
});
