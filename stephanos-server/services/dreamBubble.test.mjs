import { generateDream, examples, MODEL, cylinderExamples, hasCylinderVocabulary } from './dreamLanguage.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { samplerCapacity, idleObservation, journalCounts, governorHold, sampleDelay, collect, collectWithTiming, dreamSaveTimingForCurrentReport, eligible, quiet, seed, readDreamCounts } from './dreamBubble.mjs';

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
  assert.deepEqual(readDreamCounts(opts.file,opts.head),{saved:1,matching:1,latest:time,latestSource:'local-trigram-v1',local:1,localMatching:1,total:1,totalLocal:1,lastLocal:time});
  assert.deepEqual(readDreamCounts(opts.file,'b'.repeat(40)),{saved:1,matching:0,latest:null,latestSource:null,local:1,localMatching:0,total:1,totalLocal:1,lastLocal:time});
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
  assert.deepEqual(readDreamCounts(opts.file,opts.head),{saved:1,matching:1,latest:time,latestSource:'procedural',local:0,localMatching:0,total:1,totalLocal:0,lastLocal:null});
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

const COMPAT_PERIOD=1800000;
function compatOpts(opts,index){const now=time+index*COMPAT_PERIOD;return {...opts,now:()=>now,check:async()=>snapshot(now)}}
function compatRows(file){const db=new DatabaseSync(file,{readOnly:true});try{return db.prepare('SELECT * FROM ideas ORDER BY slot').all()}finally{db.close()}}
function compassFixtureRecord(opts,index){
 const at=time+index*COMPAT_PERIOD,slot=Math.floor(at/COMPAT_PERIOD);
 const p={schemaVersion:'stephanos.dream-causal-concept.v2',familyId:'cylinder-compass-wayfinding',triggerId:'turn-cylinder-compass',mechanismId:'tabletop-axis-lightbar',targetId:'axial-hub',responseLaw:'point-along-cylinder-axis',parameters:{selectedHub:'axial-positive',fixtureOrientationQuarterTurns:0},control:{selectedHub:'axial-negative'},expected:{axisDirection:1,controlAxisDirection:-1},siteBinding:'UNPROVEN',geometry:'UNTESTED',buildability:'UNKNOWN',player:'UNRATED'};
 const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
 const {familyId,triggerId,mechanismId,targetId,responseLaw,parameters,control,expected}=p;
 const semanticSignature=createHash('sha256').update(JSON.stringify(canonical({familyId,triggerId,mechanismId,targetId,responseLaw,parameters,control,expected}))).digest('hex');
 return {id:'DB-3790-'+slot,createdAt:new Date(at).toISOString(),head:opts.head,source:'local-causal-template-v2',category:'improve',status:'concept',slot,title:'Cylinder compass · axial-positive',interaction:'In a cylinder compass tabletop proposal, turn the selector to axial-positive at 0 quarter-turns; the axis lightbar points +X along the fixed table axis.',test:'At the same 0 quarter-turns, select axial-negative; the lightbar must switch to -X, with no change to tabletop geometry. Repeat the original input to restore the first direction.',causalProposal:p,semanticSignature};
}
function insertCompatFixture(file, record){
 const db=new DatabaseSync(file);
 try{
  db.exec("CREATE TABLE dream_pilot_slots_v2(slot INTEGER PRIMARY KEY, profile TEXT NOT NULL, token TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('RESERVED','SAVED','EXHAUSTED','DUPLICATE')))");
  const identity=record.interaction.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
  db.prepare('INSERT INTO ideas(slot,identity,record) VALUES(?,?,?)').run(record.slot,identity,JSON.stringify(record));
  db.prepare('INSERT INTO ideas(slot) VALUES(?)').run(record.slot+1);
  const insert=db.prepare('INSERT INTO dream_pilot_slots_v2 VALUES(?,?,?,?)');
  const profile='stephanos.dream-pilot-profile.v2:cylinder-compass-wayfinding';
  insert.run(record.slot,profile,'12345678-1234-4123-8123-1234567890ab','SAVED');insert.run(record.slot+1,profile,'12345678-1234-4123-8123-1234567890ac','EXHAUSTED');
 }finally{db.close()}
}
test('inert compatibility collector cannot activate typed generation or create a typed table',async t=>{
 const opts=await setup(t);
 assert.match(await collect({...opts,profile:{familyId:'cylinder-compass-wayfinding'},pilot:true,authorized:true}),/saved .* local-trigram-v1/);
 const db=new DatabaseSync(opts.file,{readOnly:true});try{assert.equal(db.prepare("SELECT count(*) n FROM sqlite_master WHERE name='dream_pilot_slots_v2'").get().n,0)}finally{db.close()}
 assert.deepEqual(Object.keys(readDreamCounts(opts.file,opts.head)).sort(),['lastLocal','latest','latestSource','local','localMatching','matching','saved','total','totalLocal'].sort());
});
test('compatibility recognizes exact typed records separately, skips consumed slots and preserves legacy phase and bytes',async t=>{
 const a=await setup(t),b=await setup(t);
 for(let i=0;i<61;i++){await collect(compatOpts(a,i));await collect(compatOpts(b,i))}
 const before=compatRows(b.file),baseline=readDreamCounts(a.file,a.head),fixture=compassFixtureRecord(b,61);
 insertCompatFixture(b.file,fixture);
 const typed=readDreamCounts(b.file,b.head);
 for(const k of Object.keys(baseline))assert.equal(typed[k],baseline[k],k);
 assert.deepEqual({typed:typed.typed,typedMatching:typed.typedMatching,typedLatest:typed.typedLatest,totalTyped:typed.totalTyped,lastTyped:typed.lastTyped,totalAllConcepts:typed.totalAllConcepts},{typed:1,typedMatching:1,typedLatest:time+61*COMPAT_PERIOD,totalTyped:1,lastTyped:time+61*COMPAT_PERIOD,totalAllConcepts:62});
 assert.equal(readDreamCounts(b.file,'b'.repeat(40)).typedMatching,0);
 assert.equal(await collect(compatOpts(b,61)),'already attempted');
 assert.equal(await collect(compatOpts(b,62)),'already attempted');
 assert.equal(await collect(compatOpts(a,63)),await collect(compatOpts(b,63)));
 assert.deepEqual(compatRows(a.file).at(-1),compatRows(b.file).at(-1));
 assert.deepEqual(compatRows(b.file).slice(0,61),before);
});
test('typed compatibility rejects wrong state, shape, nested forgery and invalid head without erasing records',async t=>{
 const opts=await setup(t);await collect(opts);
 const record=compassFixtureRecord(opts,1);insertCompatFixture(opts.file,record);
 const db=new DatabaseSync(opts.file);
 try{
  const update=db.prepare('UPDATE ideas SET record=? WHERE slot=?');
  const check=v=>{update.run(v,record.slot);assert.throws(()=>readDreamCounts(opts.file,opts.head),/DREAM_PILOT_HISTORY_UNKNOWN/)};
  check(JSON.stringify({...record,head:[opts.head]}));
  check(JSON.stringify({...record,causalProposal:{...record.causalProposal,geometry:'QUALIFIED'}}));
  const marker='{"forgery":"sentinel"}';
  check(JSON.stringify({...record,causalProposal:JSON.parse(marker)}).replace(marker,'{"forgery":'+'['.repeat(12000)+'0'+']'.repeat(12000)+'}'));
  update.run(JSON.stringify(record),record.slot);
  db.prepare("UPDATE dream_pilot_slots_v2 SET state='RESERVED' WHERE slot=?").run(record.slot);
  assert.throws(()=>readDreamCounts(opts.file,opts.head),/DREAM_PILOT_HISTORY_UNKNOWN/);
  assert.equal(db.prepare('SELECT count(*) n FROM ideas').get().n,3);
 }finally{db.close()}
});

test('malformed side table refuses before reservation, does not inflate or silently hide history',async t=>{
 for(const ddl of [
  'CREATE TABLE dream_pilot_slots_v2(slot INTEGER, profile TEXT, token TEXT, state TEXT)',
  'CREATE TABLE dream_pilot_slots_v2(profile TEXT NOT NULL, token TEXT NOT NULL,state TEXT NOT NULL)',
  'CREATE TABLE dream_pilot_slots_v2(slot INTEGER PRIMARY KEY, profile TEXT, token TEXT NOT NULL,state TEXT NOT NULL)',
  'CREATE VIEW dream_pilot_slots_v2 AS SELECT slot FROM ideas'
 ]){
  const opts=await setup(t);await collect(opts);
  const db=new DatabaseSync(opts.file);try{db.exec(ddl);if(ddl.startsWith('CREATE TABLE dream_pilot_slots_v2(slot INTEGER,')){db.exec("INSERT INTO dream_pilot_slots_v2 VALUES(1,NULL,'x','SAVED'),(1,NULL,'x','SAVED')")}}finally{db.close()}
  const before=compatRows(opts.file);
  assert.throws(()=>readDreamCounts(opts.file,opts.head),/DREAM_PILOT_HISTORY_UNKNOWN/);
  assert.equal(await collect(compatOpts(opts,1)),'held');
  assert.deepEqual(compatRows(opts.file),before);
 }
});
test('exact table rejects wrong profile, bad token, invalid state, missing slot and excessive rows before reservation',async t=>{
 const opts=await setup(t);await collect(opts);const record=compassFixtureRecord(opts,1);insertCompatFixture(opts.file,record);
 const db=new DatabaseSync(opts.file);
 try{
  const update=db.prepare('UPDATE dream_pilot_slots_v2 SET profile=?,token=?,state=? WHERE slot=?');
  const profile='stephanos.dream-pilot-profile.v2:cylinder-compass-wayfinding',token='12345678-1234-4123-8123-1234567890ab';
  const before=compatRows(opts.file);
  for(const [p,k,s] of [['foreign',token,'SAVED'],[profile,'not-a-uuid','SAVED'],[profile,token,'WRONG']]){
   db.exec('PRAGMA ignore_check_constraints=ON');update.run(p,k,s,record.slot);
   assert.throws(()=>readDreamCounts(opts.file,opts.head),/DREAM_PILOT_HISTORY_UNKNOWN/);
   assert.equal(await collect(compatOpts(opts,3)),'held');assert.deepEqual(compatRows(opts.file),before);
  }
  update.run(profile,token,'SAVED',record.slot);db.exec('PRAGMA ignore_check_constraints=OFF');
  db.prepare("INSERT INTO dream_pilot_slots_v2 VALUES(?,?,?,'RESERVED')").run(record.slot+100,profile,token);
  assert.equal(await collect(compatOpts(opts,3)),'held');assert.deepEqual(compatRows(opts.file),before);
  db.exec('BEGIN');const insert=db.prepare("INSERT INTO dream_pilot_slots_v2 VALUES(?,?,?,'EXHAUSTED')");for(let i=0;i<4097;i++)insert.run(record.slot+1000+i,profile,token);db.exec('COMMIT');
  assert.throws(()=>readDreamCounts(opts.file,opts.head),/DREAM_PILOT_HISTORY_UNKNOWN/);
  assert.equal(await collect(compatOpts(opts,3)),'held');assert.deepEqual(compatRows(opts.file),before);
 }finally{db.close()}
});
test('loss of genuine typed side-table is held both before reservation and between final observation and save',async t=>{
 const opts=await setup(t);await collect(opts);const record=compassFixtureRecord(opts,1);insertCompatFixture(opts.file,record);
 const before=compatRows(opts.file),o=compatOpts(opts,3);let calls=0;
 assert.equal(await collect({...o,check:async()=>{
   if(++calls===2){const db=new DatabaseSync(opts.file);try{db.exec('DROP TABLE dream_pilot_slots_v2')}finally{db.close()}}
   return snapshot(o.now());
 }}),'held');
 const after=compatRows(opts.file);
 assert.deepEqual(after.slice(0,before.length),before);assert.equal(after.at(-1).slot,Math.floor(o.now()/COMPAT_PERIOD));assert.equal(after.at(-1).identity,null);assert.equal(after.at(-1).record,null);
 assert.throws(()=>readDreamCounts(opts.file,opts.head),/DREAM_PILOT_HISTORY_UNKNOWN/);
 assert.equal(await collect(compatOpts(opts,4)),'held');assert.deepEqual(compatRows(opts.file),after);
});

test('counterfeit ideas table without exact primary and unique identity constraints cannot enter compatibility contract',async t=>{
 const opts=await setup(t);const db=new DatabaseSync(opts.file);
 try{db.exec('CREATE TABLE ideas(slot INTEGER,identity TEXT,record TEXT)')}finally{db.close()}
 assert.equal(await collect(opts),'held');
 assert.throws(()=>readDreamCounts(opts.file,opts.head),/DREAM_PILOT_HISTORY_UNKNOWN/);
 assert.deepEqual(compatRows(opts.file),[]);
});
test('oversized side metadata is refused without returning or parsing it',async t=>{
 const opts=await setup(t);await collect(opts);const record=compassFixtureRecord(opts,1);insertCompatFixture(opts.file,record);
 const db=new DatabaseSync(opts.file);try{db.prepare('UPDATE dream_pilot_slots_v2 SET token=? WHERE slot=?').run('x'.repeat(20000),record.slot)}finally{db.close()}
 const before=compatRows(opts.file);assert.equal(await collect(compatOpts(opts,3)),'held');
 assert.throws(()=>readDreamCounts(opts.file,opts.head),/DREAM_PILOT_HISTORY_UNKNOWN/);
 assert.deepEqual(compatRows(opts.file),before);
});

test('a typed owner tagging a legacy reservation during final check prevents both save and null-row cleanup',async t=>{
 for(const [existingTable,admittedFinal] of [[true,true],[false,true],[true,false],[false,false]]){
  const opts=await setup(t);await collect(opts);
  const atIndex=existingTable?3:1;
  if(existingTable)insertCompatFixture(opts.file,compassFixtureRecord(opts,1));
  const o=compatOpts(opts,atIndex),slot=Math.floor(o.now()/COMPAT_PERIOD);let calls=0;
  assert.equal(await collect({...o,check:async()=>{
   if(++calls!==2)return snapshot(o.now());
   const db=new DatabaseSync(opts.file);
   try{
    if(!existingTable)db.exec("CREATE TABLE dream_pilot_slots_v2(slot INTEGER PRIMARY KEY, profile TEXT NOT NULL, token TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('RESERVED','SAVED','EXHAUSTED','DUPLICATE')))");
    db.prepare("INSERT INTO dream_pilot_slots_v2 VALUES(?,?,?,'RESERVED')").run(slot,'stephanos.dream-pilot-profile.v2:cylinder-compass-wayfinding','12345678-1234-4123-8123-1234567890af');
   }finally{db.close()}
   return admittedFinal?snapshot(o.now()):null;
  }}),'held');
  assert.equal(calls,2);
  const db=new DatabaseSync(opts.file,{readOnly:true});try{
   const row=db.prepare('SELECT * FROM ideas WHERE slot=?').get(slot);assert.equal(row.identity,null);assert.equal(row.record,null);
   assert.equal(db.prepare('SELECT state FROM dream_pilot_slots_v2 WHERE slot=?').get(slot).state,'RESERVED');
  }finally{db.close()}
 }
});

test('measured collection separates final resource wait and preserves exact deterministic saved record bytes',async t=>{
 const plain=await setup(t),timed=await setup(t);
 assert.match(await collect(plain),/saved .* local-trigram-v1/);
 let checks=0;
 const result=await collectWithTiming({...timed,check:async()=>{
   if(++checks===2)await new Promise(resolve=>setTimeout(resolve,25));
   return snapshot();
 }});
 assert.match(result.verdict,/saved .* local-trigram-v1/);assert.equal(checks,2);
 const observed=result.saveTiming;
 assert.equal(observed.sourceHead,timed.head);assert.equal(observed.source,'local-trigram-v1');assert.equal(observed.createdAtUtc,new Date(time).toISOString());
 assert.equal(observed.dreamId,'DB-3790-'+Math.floor(time/COMPAT_PERIOD));
 assert.ok(observed.finalResourceCheckMs>=15);
 for(const name of ['reservationAndGenerationMs','finalResourceCheckMs','atomicJournalWriteMs','totalAfterInitialPermissionMs'])assert.ok(Number.isFinite(observed[name])&&observed[name]>=0);
 assert.ok(observed.totalAfterInitialPermissionMs>=observed.finalResourceCheckMs);
 assert.deepEqual(compatRows(timed.file),compatRows(plain.file));
 assert.deepEqual(readDreamCounts(timed.file,timed.head),readDreamCounts(plain.file,plain.head));
 const projected=dreamSaveTimingForCurrentReport(observed,readDreamCounts(timed.file,timed.head),'SAVED',timed.head);
 assert.equal(projected.dreamId,observed.dreamId);assert.equal(projected.source,observed.source);assert.ok(Object.isFrozen(projected));assert.ok(projected.finalResourceCheckMs>=15);
 assert.deepEqual(await collectWithTiming(timed),{verdict:'already attempted',saveTiming:null});
});

test('no fresh timing on resource hold, duplicate attempt or historical/mismatched report',async t=>{
 const opts=await setup(t);let checks=0;
 const held=await collectWithTiming({...opts,check:async()=>++checks===1?snapshot():null});
 assert.deepEqual(held,{verdict:'held',saveTiming:null});
 assert.equal(readDreamCounts(opts.file,opts.head).saved,0);
 const result=await collectWithTiming(opts);
 const counts=readDreamCounts(opts.file,opts.head);
 for(const [v,c,state,h] of [
   [result.saveTiming,null,'SAVED',opts.head],
   [result.saveTiming,counts,'HELD',opts.head],
   [result.saveTiming,{...counts,latest:time+COMPAT_PERIOD},'SAVED',opts.head],
   [result.saveTiming,{...counts,matching:0},'SAVED',opts.head],
   [result.saveTiming,counts,'SAVED','f'.repeat(40)],
   [{...result.saveTiming,dreamId:'DB-3790-999'},counts,'SAVED',opts.head],
   [{...result.saveTiming,atomicJournalWriteMs:Infinity},counts,'SAVED',opts.head]
 ])assert.equal(dreamSaveTimingForCurrentReport(v,c,state,h),null);
});


test('private final-check breakdown preserves fresh wait, retry, hold and abort semantics',async()=>{
 const {measureFinalResourceCheckV1,finalCheckBreakdownForCurrentReportV1}=await import('./dreamBubble.mjs');
 let now=0,waitCalls=0,checks=0,state='CPU';const signal={aborted:false};const clock=()=>now;
 const run=async()=>{waitCalls++;now+=1500};
 const good=await measureFinalResourceCheckV1({wait:run,state:()=>state,signal,clock,check:async t=>{
   checks++;
   if(checks===1){now+=10;return null}
   t.workerCalls++;t.workerIdleMs+=20;now+=20;
   t.governorReads++;t.governorFileMs+=7;now+=7;
   t.directObservations++;t.directObservationMs+=750;now+=750;
   t.workerCalls++;t.workerIdleMs+=15;now+=15;
   now+=23;return {ok:true};
 }});
 assert.deepEqual(good.final,{ok:true});assert.equal(waitCalls,2);assert.equal(checks,2);
 assert.deepEqual(good.timing,{attempts:2,workerCalls:2,governorReads:1,directObservations:1,sampleWaitMs:3000,workerIdleMs:35,governorFileMs:7,directObservationMs:750,otherCheckMs:33});
 assert.deepEqual(finalCheckBreakdownForCurrentReportV1(good.timing,{finalResourceCheckMs:3825}),{...good.timing,residualMs:0});
 assert.equal(finalCheckBreakdownForCurrentReportV1(good.timing,{finalResourceCheckMs:3825.675}).residualMs,.675);
 assert.equal(finalCheckBreakdownForCurrentReportV1(good.timing,{finalResourceCheckMs:3824.9995}).residualMs,0);
 for(const invalid of [{...good.timing,attempts:6},{...good.timing,workerCalls:5},{...good.timing,directObservations:3},{...good.timing,sampleWaitMs:Infinity},{...good.timing,directObservationMs:-1}])assert.equal(finalCheckBreakdownForCurrentReportV1(invalid,{finalResourceCheckMs:3825}),null);
 assert.equal(finalCheckBreakdownForCurrentReportV1(good.timing,null),null);
 assert.equal(finalCheckBreakdownForCurrentReportV1(good.timing,{finalResourceCheckMs:3824}),null);
 waitCalls=checks=0;
 const cpuHold=await measureFinalResourceCheckV1({wait:run,state:()=>state,signal,clock,check:async()=>{checks++;return null}});
 assert.equal(cpuHold.final,null);assert.equal(waitCalls,5);assert.equal(checks,5);
 waitCalls=checks=0;state='WORKER';
 const workerHold=await measureFinalResourceCheckV1({wait:run,state:()=>state,signal,clock,check:async()=>{checks++;return null}});
 assert.equal(workerHold.final,null);assert.equal(waitCalls,1);assert.equal(checks,1);
 waitCalls=checks=0;state='CPU';
 const aborted=await measureFinalResourceCheckV1({wait:async()=>{await run();signal.aborted=true},state:()=>state,signal,clock,check:async()=>{checks++;return null}});
 assert.equal(aborted.final,null);assert.equal(waitCalls,1);assert.equal(checks,1);
});
test('measure final check ordinary snapshot path requires no direct probe',async()=>{
 const {measureFinalResourceCheckV1,finalCheckBreakdownForCurrentReportV1}=await import('./dreamBubble.mjs');
 let now=0;
 const result=await measureFinalResourceCheckV1({wait:async()=>{now+=1500},state:()=> 'JOURNAL',signal:{aborted:false},clock:()=>now,check:async t=>{
   t.workerCalls++;t.workerIdleMs+=3;now+=3;t.governorReads++;t.governorFileMs+=2;now+=2;return snapshot();
 }});
 assert.equal(result.timing.attempts,1);assert.equal(result.timing.directObservations,0);
 assert.equal(result.timing.sampleWaitMs,1500);assert.equal(result.timing.otherCheckMs,0);
 const normal=finalCheckBreakdownForCurrentReportV1(result.timing,{finalResourceCheckMs:1505});
 assert.equal(normal.directObservations,0);assert.equal(normal.residualMs,0);
 const zero={...result.timing,sampleWaitMs:0,workerIdleMs:0,governorFileMs:0,directObservationMs:0,otherCheckMs:0};
 for(const [bad,outer] of [
   [zero,1505],[zero,-.005],
   [{...result.timing,sampleWaitMs:1489.999},1505],
   [{...result.timing,directObservationMs:1},1506],
   [{...result.timing,directObservations:1,directObservationMs:1},1506],
   [{...result.timing,workerCalls:2},1505],
   [{...result.timing,governorReads:2,attempts:2,sampleWaitMs:3000},3005],
   [{...result.timing,directObservations:2,workerCalls:3},1505],
   [result.timing,-.005],[result.timing,Infinity],[result.timing,86400001]
 ])assert.equal(finalCheckBreakdownForCurrentReportV1(bad,{finalResourceCheckMs:outer}),null);
});

test('private qualification: no persistent state from optional diversity generator, identical existing legacy and typed records',async t=>{
 const opts=await setup(t);
 for(let i=0;i<61;i++)await collect(compatOpts(opts,i));
 insertCompatFixture(opts.file,compassFixtureRecord(opts,61));
 const {readFile,readdir}=await import('node:fs/promises');
 const {dirname}=await import('node:path');
 const module=await import('./dreamLanguage.mjs');
 function evidence(){
   const db=new DatabaseSync(opts.file,{readOnly:true});
   try{
    return {rows:db.prepare('SELECT * FROM ideas ORDER BY slot').all(),
      typed:db.prepare('SELECT * FROM dream_pilot_slots_v2 ORDER BY slot').all(),
      schema:db.prepare('SELECT type,name,tbl_name,sql FROM sqlite_master ORDER BY name').all()};
   }finally{db.close()}
 }
 const state=evidence(), before=await readFile(opts.file), filesBefore=await readdir(dirname(opts.file));
 const count=readDreamCounts(opts.file,opts.head);
 assert.equal(count.total,61);assert.equal(count.totalTyped,1);
 if(module.generateDreamWithBoundedTriggerDiversityV1){
  const recent=new Set(state.rows.filter(row=>row.record).slice(-48).map(row=>JSON.parse(row.record).interaction));
  const savedRecent=[...recent];
  for(let slot=1000000;slot<1000500;slot++)assert.ok(module.generateDreamWithBoundedTriggerDiversityV1(slot,'orchard',recent));
  assert.deepEqual([...recent],savedRecent);
 }
 assert.deepEqual(evidence(),state);
 assert.deepEqual(await readFile(opts.file),before);
 assert.deepEqual(await readdir(dirname(opts.file)),filesBefore);
 assert.deepEqual(readDreamCounts(opts.file,opts.head),count);
 assert.equal(await collect(compatOpts(opts,61)),'already attempted');
 assert.equal(await collect(compatOpts(opts,62)),'already attempted');
 assert.match(await collect(compatOpts(opts,63)),/saved/);
 const after=evidence();
 assert.deepEqual(after.rows.slice(0,state.rows.length),state.rows);
 assert.deepEqual(after.typed,state.typed);assert.deepEqual(after.schema,state.schema);
 const summary={beforeHash:createHash('sha256').update(JSON.stringify({state,count})).digest('hex'),
  afterHash:createHash('sha256').update(JSON.stringify({state:after,count:readDreamCounts(opts.file,opts.head)})).digest('hex'),
  schemaTables:after.schema.filter(x=>x.type==='table').length,optionalCalls:module.generateDreamWithBoundedTriggerDiversityV1?500:0,
  beforeRows:state.rows.length,afterRows:after.rows.length,typedRows:after.typed.length};
 console.log('PRIVATE_STATE_FINGERPRINT '+JSON.stringify(summary));
});

test('final admission timestamp owns the exact saved half-hour slot and timing report',async()=>{
 const boundary=Date.parse('2026-12-28T12:30:00.000Z'),pre=boundary-1,head='a'.repeat(40),period=1800000;
 const opts={file:':memory:',head,signal:new AbortController().signal,check:async()=>snapshot(pre)};
 let calls=0;
 const saved=await collectWithTiming({...opts,now:()=>++calls<=4?pre:boundary});
 assert.match(saved.verdict,/^saved /);assert(saved.saveTiming);
 assert.equal(saved.saveTiming.createdAtUtc,new Date(pre).toISOString());
 assert.equal(saved.saveTiming.dreamId,'DB-3790-'+Math.floor(Date.parse(saved.saveTiming.createdAtUtc)/period));
 assert.ok(dreamSaveTimingForCurrentReport(saved.saveTiming,{matching:1,latest:pre,latestSource:saved.saveTiming.source,localMatching:saved.saveTiming.source==='local-trigram-v1'?1:0},'SAVED',head));
 assert.equal(calls,3);
 calls=0;
 const crossed=await collectWithTiming({...opts,now:()=>++calls<=2?pre:boundary});
 assert.equal(crossed.verdict,'held');assert.equal(crossed.saveTiming,null);
 let checks=0;
 const lost=await collectWithTiming({...opts,now:()=>pre,check:async()=>++checks===1?snapshot(pre):null});
 assert.equal(lost.verdict,'held');assert.equal(lost.saveTiming,null);
 const ordinary=await collectWithTiming({...opts,now:()=>pre});
 assert.match(ordinary.verdict,/^saved /);assert.equal(ordinary.saveTiming.createdAtUtc,new Date(pre).toISOString());
});

test('private save timing binds the exact selected legacy row source, not aggregate model counts',()=>{
 const head='a'.repeat(40),at=Date.parse('2026-12-28T12:29:59.999Z');
 const local='local-trigram-v1',procedural='procedural';
 const value={dreamId:'DB-3790-'+Math.floor(at/1800000),createdAtUtc:new Date(at).toISOString(),sourceHead:head,source:local,
   reservationAndGenerationMs:15,finalResourceCheckMs:1500,atomicJournalWriteMs:2,totalAfterInitialPermissionMs:1517};
 const counts={matching:2,localMatching:1,latest:at,latestSource:local};
 assert.deepEqual(dreamSaveTimingForCurrentReport(value,counts,'SAVED',head),value);
 const proc={...value,source:procedural};
 const procCounts={...counts,latestSource:procedural};
 assert.deepEqual(dreamSaveTimingForCurrentReport(proc,procCounts,'SAVED',head),proc);
 for(const [v,c] of [
  [{...value,source:undefined},counts],
  [{...value,source:'local-causal-template-v2'},counts],
  [value,{...counts,latestSource:undefined}],[value,{...counts,latestSource:null}],[value,procCounts],[proc,counts],
  [value,{...counts,localMatching:0}],[proc,{...procCounts,localMatching:2}],
  [value,{...counts,localMatching:'1'}],[value,{...counts,localMatching:3}],
  [{...value,createdAtUtc:value.createdAtUtc.replace('Z','+00:00')},counts],
  [{...value,sourceHead:head+'\n'},counts]
 ])assert.equal(dreamSaveTimingForCurrentReport(v,c,'SAVED',head),null);
 assert.equal(dreamSaveTimingForCurrentReport({...value,sourceHead:'a'},counts,'SAVED','a'),null);
 assert.equal(dreamSaveTimingForCurrentReport(value,counts,'SLOT_USED',head),null);
});
