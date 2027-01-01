import { generateDream, MODEL } from './dreamLanguage.mjs';
import { createHash, randomUUID } from 'node:crypto';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { mkdir, readFile, lstat, rename, writeFile, unlink } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { DatabaseSync } from 'node:sqlite';
import { performance } from 'node:perf_hooks';
import { getRuntimePath } from '../../shared/agents/runtimeBoundaryRegistry.mjs';
import { isParallelSeedLocalWorkAllowedV1 } from '../../shared/runtime/seedCanopyParallelResourceV1.mjs';

// Inert typed-history compatibility: reconstruct expected compass records only for read validation.
// No typed writer, profile admission, reservation creation or public activation is included.
const COMPASS_MODEL='local-causal-template-v2';
const COMPASS_SCHEMA='stephanos.dream-causal-concept.v2';
const range=(n,start=0)=>Array.from({length:n},(_,i)=>i+start);
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
function compassSignature(p){
 const {familyId,triggerId,mechanismId,targetId,responseLaw,parameters,control,expected}=p;
 return createHash('sha256').update(JSON.stringify(canonical({familyId,triggerId,mechanismId,targetId,responseLaw,parameters,control,expected}))).digest('hex');
}
function typed(familyId,triggerId,mechanismId,targetId,responseLaw,parameters,control,expected,title,interaction,test){
 const causalProposal={schemaVersion:COMPASS_SCHEMA,familyId,triggerId,mechanismId,targetId,responseLaw,parameters,control,expected,siteBinding:'UNPROVEN',geometry:'UNTESTED',buildability:'UNKNOWN',player:'UNRATED'};
 return {title,interaction,test,causalProposal,semanticSignature:compassSignature(causalProposal)};
}
function grid(keys,axes,produce){
 const size=axes.reduce((a,b)=>a*b.length,1);
 return {size,produce(index){
   const value={};for(let i=axes.length-1;i>=0;i--){value[keys[i]]=axes[i][index%axes[i].length];index=Math.floor(index/axes[i].length)}
   return produce(value);
 }};
}
const compass=grid(['selectedHub','fixtureOrientationQuarterTurns'],[['axial-positive','axial-negative'],range(4)],p=>{
   const selected=p.selectedHub==='axial-positive'?1:-1;
   const control={selectedHub:selected===1?'axial-negative':'axial-positive'};
   return typed('cylinder-compass-wayfinding','turn-cylinder-compass','tabletop-axis-lightbar','axial-hub','point-along-cylinder-axis',p,control,{axisDirection:selected,controlAxisDirection:-selected},
     'Cylinder compass · '+p.selectedHub,
     'In a cylinder compass tabletop proposal, turn the selector to '+p.selectedHub+' at '+p.fixtureOrientationQuarterTurns+' quarter-turns; the axis lightbar points '+(selected===1?'+X':'-X')+' along the fixed table axis.',
     'At the same '+p.fixtureOrientationQuarterTurns+' quarter-turns, select '+control.selectedHub+'; the lightbar must switch to '+(selected===1?'-X':'+X')+', with no change to tabletop geometry. Repeat the original input to restore the first direction.');
 });

const normalize=v=>v.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const COMPASS_PROFILE = Object.freeze({schemaVersion:'stephanos.dream-pilot-profile.v2',familyId:'cylinder-compass-wayfinding',source:COMPASS_MODEL,conceptOnly:true});
// Bound shape traversal by the authored expected record, not untrusted journal depth.
function equalExpectedCompass(actual, expected) {
  if (expected===null || typeof expected!=='object') return actual===expected;
  if (!actual || typeof actual!=='object' || Array.isArray(actual)!==Array.isArray(expected)) return false;
  const keys=Object.keys(expected);
  return Object.keys(actual).length===keys.length
    && keys.every(k=>Object.hasOwn(actual,k)&&equalExpectedCompass(actual[k],expected[k]));
}
// Internal contextual validator; outer readDreamCounts checks ID, status and time/slot. This is shape and deterministic-content validation only, never native provenance or approval.
function isCompassPilotRecord(record,identity,slot){
 if(!record||typeof identity!=='string'||typeof record.head!=='string'||!/^([0-9a-f]{40})$/.test(record.head)||record.source!==COMPASS_MODEL||record.slot!==slot)return false;
 const keys=['id','createdAt','head','source','category','status','slot','title','interaction','test','causalProposal','semanticSignature'];
 if(Object.keys(record).sort().join('|')!==keys.sort().join('|'))return false;
 if(!['improve','discover','combine','experiment','speculate','wildcard'].includes(record.category))return false;
 for(let i=0;i<compass.size;i++){
  const d=compass.produce(i);
  if(record.semanticSignature!==d.semanticSignature)continue;
  return record.title===d.title&&record.interaction===d.interaction&&record.test===d.test&&
   identity===normalize(d.interaction)&&equalExpectedCompass(record.causalProposal,d.causalProposal);
 }
 return false;
}

const DREAM_IDEAS_TABLE_SQL="CREATE TABLE ideas(slot INTEGER PRIMARY KEY, identity TEXT UNIQUE, record TEXT)";
const COMPASS_TABLE_SQL="CREATE TABLE dream_pilot_slots_v2(slot INTEGER PRIMARY KEY, profile TEXT NOT NULL, token TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('RESERVED','SAVED','EXHAUSTED','DUPLICATE')))";
const COMPASS_PROFILE_ID=COMPASS_PROFILE.schemaVersion+':'+COMPASS_PROFILE.familyId;
const COMPASS_HISTORY_CAP=4096;
const COMPASS_RECORD_CAP=8192;
const COMPASS_UNKNOWN='DREAM_PILOT_HISTORY_UNKNOWN';
function compassHistoryUnknown(){throw Error(COMPASS_UNKNOWN)}
function validateCompassHistory(db) {
  try{return validateCompassHistoryRows(db)}catch{compassHistoryUnknown()}
}
function validateCompassHistoryRows(db) {
  const schema=db.prepare("SELECT name,type,CASE WHEN length(sql)<=512 THEN sql END AS sql FROM sqlite_master WHERE name=? COLLATE NOCASE");
  const ideas=schema.all('ideas');
  if(ideas.length!==1||ideas[0].name!=='ideas'||ideas[0].type!=='table'||ideas[0].sql!==DREAM_IDEAS_TABLE_SQL)compassHistoryUnknown();
  const table=schema.all('dream_pilot_slots_v2');
  if(table.length>1 || (table.length && (table[0].name!=='dream_pilot_slots_v2' || table[0].type!=='table' || table[0].sql!==COMPASS_TABLE_SQL))) compassHistoryUnknown();
  const tagged=table.length===1;
  const savedSlots=new Set();
  const getRecord=db.prepare('SELECT record FROM ideas WHERE slot=?');
  if(tagged){
    // Bound row count and avoid loading hostile oversized record text.
    const rows=db.prepare("SELECT p.slot,CASE WHEN typeof(p.profile)='text' AND length(p.profile)<=128 THEN p.profile END AS profile,CASE WHEN typeof(p.token)='text' AND length(p.token)=36 THEN p.token END AS token,CASE WHEN typeof(p.state)='text' AND length(p.state)<=16 THEN p.state END AS state,i.slot AS ideaSlot,typeof(i.identity) AS identityType,length(i.identity) AS identityLength,typeof(i.record) AS recordType,length(i.record) AS recordLength FROM dream_pilot_slots_v2 p LEFT JOIN ideas i ON i.slot=p.slot LIMIT ?").all(COMPASS_HISTORY_CAP+1);
    if(rows.length>COMPASS_HISTORY_CAP) compassHistoryUnknown();
    const identities=db.prepare('SELECT identity FROM ideas WHERE slot=?');
    for(const row of rows){
      if(!Number.isSafeInteger(row.slot) || row.slot<0 || row.ideaSlot!==row.slot || row.profile!==COMPASS_PROFILE_ID
        || typeof row.token!=='string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(row.token)
        || !['RESERVED','SAVED','EXHAUSTED','DUPLICATE'].includes(row.state)) compassHistoryUnknown();
      if(row.state!=='SAVED'){
        if(row.identityType!=='null'||row.recordType!=='null') compassHistoryUnknown();
        continue;
      }
      if(savedSlots.size>=8 || row.identityType!=='text' || !Number.isInteger(row.identityLength) || row.identityLength>1024 || row.recordType!=='text' || !Number.isInteger(row.recordLength) || row.recordLength>COMPASS_RECORD_CAP) compassHistoryUnknown();
      let entry;
      try{entry=JSON.parse(getRecord.get(row.slot).record)}catch{compassHistoryUnknown()}
      if(!entry||entry.id!=='DB-3790-'+row.slot||entry.status!=='concept'||Math.floor(Date.parse(entry.createdAt)/period)!==row.slot
        || !isCompassPilotRecord(entry,identities.get(row.slot).identity,row.slot)) compassHistoryUnknown();
      savedSlots.add(row.slot);
    }
  }
  // The eight canonical identities are indexed by the original UNIQUE
  // identity constraint. No whole-journal scan or arbitrary record traversal.
  // A lost side-table with a valid previously saved compass record is a hold.
  const lookup=db.prepare('SELECT slot,typeof(record) AS recordType,length(record) AS recordLength FROM ideas WHERE identity=?');
  for(let i=0;i<compass.size;i++){
    const row=lookup.get(normalize(compass.produce(i).interaction));
    if(!row)continue;
    if(row.recordType!=='text'||!Number.isInteger(row.recordLength)||row.recordLength>COMPASS_RECORD_CAP) compassHistoryUnknown();
    let entry;
    try{entry=JSON.parse(getRecord.get(row.slot).record)}catch{compassHistoryUnknown()}
    if(!entry||typeof entry.source!=='string') compassHistoryUnknown();
    if(entry.source===COMPASS_MODEL&&!savedSlots.has(row.slot)) compassHistoryUnknown();
  }
  return tagged;
}
function compassAtomic(db,fn,mode='IMMEDIATE'){
  db.exec('BEGIN '+mode);
  try{const value=fn();db.exec('COMMIT');return value}
  catch(e){db.exec('ROLLBACK');throw e}
}

const identityFor = idea => idea.interaction.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const period = 30 * 60_000;
const places = ['orchard','tidal library','glass foundry','orbital garden','canal','rain observatory','ice cavern','floating station','night market','desert harbour','reef','cloud city','underwater theatre'];
const events = ['a visitor pauses','two shadows cross','a seed lands','a bell falls silent','a path is retraced','the tide turns','a gate closes','a light goes out','someone changes direction','two clocks agree','a bridge is crossed'];
const changes = ['reveal an earlier version of the room','rotate the local sky','weave a footpath between the last two events','translate the interval into a constellation','send a pulse along the floor','grow a staircase in miniature','reverse the flow of droplets','project a possible future onto a wall','split the scene into parallel histories','pass a colour to the nearest neighbour','show the hidden structure beneath the surface','freeze a reflection until the next event','unfold a map from the shadows','replay the route of the previous visitor','turn distance into ripples','shift the seasons in one small patch','assemble a sculpture from the last three positions'];
const categories = ['improve','discover','combine','experiment','speculate','improve','discover','wildcard','combine','experiment','improve','discover','speculate','combine','improve','experiment','discover','wildcard','combine','improve'];

const rules = [
  'Each repetition inherits one detail from the last visitor.',
  'Only the reflection shows the change.',
  'Everything resets at dawn except the most frequent pattern.',
  'The opposite side of the scene responds one beat later.',
  'A tiny companion learns the pattern and tries to anticipate you.',
  'The change travels outward like a wave.',
  'Each cycle lasts half as long as the last, down to three seconds.',
  'Two nearby events cancel each other.',
  'The result remains hidden until the observer looks away.',
  'The newest change displaces the oldest of three.',
  'Every third event reverses the sequence.',
  'Each change leaves a fossil in the floor.',
  'A second visitor sees the cause and effect in reverse order.',
  'The pattern spreads only through connected objects.',
  'The response is delayed by the length of the last pause.',
  'A miniature moon records the total number of changes.',
  'A neighbouring habitat receives an inverted copy.',
  'The last five changes merge into a new landmark.',
  'The effects migrate slowly toward the oldest object.'
];

export function seed(n) {
  const place = places[n % places.length], event = events[n % events.length];
  const effect = changes[n % changes.length];
  return { title: place + ' · ' + event, interaction: 'In the ' + place + ', whenever ' + event + ', ' + effect + '. ' + rules[n % rules.length],
    test: 'In a seated tabletop copy of the ' + place + ', trigger this twice. Can you predict the third response with no labels?' };
}

export function eligible(g, now = Date.now()) {
  const gpu = g?.gpuAfter;
  return isParallelSeedLocalWorkAllowedV1(g, now) && g.overrideMode === 'AUTO'
    && g.dependencyObservationKnown === true && g.nativeProbeCustodyHeld === false
    && g.vramPressure === false && g.ollamaRuntimeHardBlocked === false
    && gpu?.available === true && Number.isFinite(gpu.memoryFreeMiB) && gpu.memoryFreeMiB >= 4096
    && Number.isInteger(gpu.utilizationGpuPercent) && gpu.utilizationGpuPercent >= 0
    && gpu.utilizationGpuPercent < 20 && Array.isArray(g.loadedModelsAfter);
}

// This lane is only for the in-process word sampler. An observation never
// grants GPU use, model loading, controller actions or workspace changes.
const observations = new WeakSet();
export function idleObservation(value, now=Date.now()) {
  const age=now-Date.parse(value?.observedAtUtc);
  return value?.schemaVersion==='stephanos.gaming-resource-admission-observation.v1'
    && value.readOnly===true && value.signalActive===false && value.preparePending===false
    && value.overrideMode==='AUTO' && age>=0 && age<10000;
}
function permitted(value,now) {
  return eligible(value,now) || (observations.has(value) && idleObservation(value,now));
}
const runFile=promisify(execFile);
async function observeCpu(signal) {
  const executable=join(process.env.SystemRoot || 'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
  const script=fileURLToPath(new URL('../../scripts/windows/run-vr-resource-governor.ps1',import.meta.url));
  const {stdout}=await runFile(executable,['-NoProfile','-NonInteractive','-File',script,'-Action','ObserveAdmission'],
    {windowsHide:true,timeout:10000,maxBuffer:8192,signal});
  const observation=JSON.parse(stdout.replace(/^\uFEFF/,'').trim());
  if (idleObservation(observation)) observations.add(Object.freeze(observation));
  return observation;
}

function cpu() {
  return os.cpus().map(({ times }) => [times.idle, Object.values(times).reduce((a,b) => a+b,0)]);
}
export function samplerCapacity(before, after, stats) {
  if (!before.length || before.length !== after.length) return false;
  const usage = after.map(([idle,total],i) => 1 - (idle-before[i][0])/(total-before[i][1]));
  if (!usage.every(x=>x>=0 && x<=1)) return false;
  const mean=usage.reduce((a,b)=>a+b,0)/usage.length;
  const peak=Math.max(...usage);
  // Only the in-process word sampler can use a majority-free CPU. Keep
  // the peak limit and require direct game admission for this tier.
  const ordinary=peak<.75 && mean<.25;
  const spare=peak<.75 && mean<.50 && usage.length>=4;
  if (stats) {
    stats.samples++;
    stats.minMean=Math.min(stats.minMean,Math.round(mean*100));
    stats.minPeak=Math.min(stats.minPeak,Math.round(peak*100));
    if (ordinary || spare) stats.quietSamples++;
  }
  return ordinary ? 'quiet' : spare ? 'spare' : false;
}
export function quiet(before, after, stats) {
  return samplerCapacity(before,after,stats)==='quiet';
}

// One durable slot per half hour, including across restarts and overlapping hosts.
// All generated text is inert. No commands, world writes, network fallback or publishing.
async function collectMeasured({ file, head, check, signal, now = Date.now }) {
  const initial = await check();
  if (!permitted(initial, now()) || signal.aborted) return 'held';
  const started=performance.now();
  const db = new DatabaseSync(file);
  const slot = Math.floor(now()/period);
  try {
    let reservation;
    try{
      reservation=compassAtomic(db,()=>{
        db.exec('CREATE TABLE IF NOT EXISTS ideas(slot INTEGER PRIMARY KEY, identity TEXT UNIQUE, record TEXT)');
        const tagged=validateCompassHistory(db);
        if (!db.prepare('INSERT OR IGNORE INTO ideas(slot) VALUES (?)').run(slot).changes) return null;
        const legacyFilter=tagged ? ' WHERE NOT EXISTS(SELECT 1 FROM dream_pilot_slots_v2 p WHERE p.slot=ideas.slot)' : '';
        const n=db.prepare('SELECT count(*) AS n FROM ideas'+legacyFilter).get().n-1;
        const recent=db.prepare('SELECT record FROM ideas WHERE record IS NOT NULL'+(legacyFilter?' AND NOT EXISTS(SELECT 1 FROM dream_pilot_slots_v2 p WHERE p.slot=ideas.slot)':'')+' ORDER BY slot DESC LIMIT 48').all();
        return {n,recent,tagged};
      });
    }catch(e){if(e?.message===COMPASS_UNKNOWN)return 'held';throw e}
    if(!reservation)return 'already attempted';
    const {n,recent}=reservation;
    // A concurrent qualified owner may add a tag while the resource check awaits.
    // Never modify an empty row we can no longer prove belongs to the legacy lane.
    const ownLegacySlot=()=>{
      const tagged=validateCompassHistory(db);
      if(tagged!==reservation.tagged || (tagged && db.prepare('SELECT 1 FROM dream_pilot_slots_v2 WHERE slot=?').get(slot))) compassHistoryUnknown();
    };
    const releaseLegacySlot=()=>{
      try{compassAtomic(db,()=>{
        ownLegacySlot();
        db.prepare('DELETE FROM ideas WHERE slot=? AND identity IS NULL AND record IS NULL').run(slot);
      })}catch(e){if(e?.message!==COMPASS_UNKNOWN)throw e}
    };
    const category=categories[n % categories.length];
    // No outside inference or GPU allocation. Preserve the full-history unique identity.
    const avoid = new Set(recent.map(row=>JSON.parse(row.record).interaction));
    let idea, source;
    const exists = db.prepare('SELECT 1 FROM ideas WHERE identity=?');
    for (let attempt=0; attempt<4; attempt++) {
      const candidate = generateDream(slot+attempt*65537, places[n % places.length], avoid);
      if (!candidate) break;
      if (!exists.get(identityFor(candidate))) { idea=candidate; break; }
      avoid.add(candidate.interaction);
    }
    source = idea ? MODEL : 'procedural';
    idea ??= seed(n);
    const finalStarted=performance.now();
    const final = await check();
    const finalEnded=performance.now();
    const finalAt = now();
    if (!permitted(final, finalAt) || signal.aborted || Math.floor(finalAt/period) !== slot) {
      // This invocation inserted the reservation. Release only an empty slot
      // so a later eligible tick can resume without deleting saved concepts.
      releaseLegacySlot();
      return 'held';
    }
    const identity = identityFor(idea);
    const record = { id:'DB-3790-' + slot, createdAt:new Date(finalAt).toISOString(), head,
      source, category, status:'concept', ...idea };
    try{
      const commitStarted=performance.now();
      const verdict=compassAtomic(db,()=>{
        ownLegacySlot();
        return db.prepare('UPDATE OR IGNORE ideas SET identity=?,record=? WHERE slot=? AND record IS NULL')
          .run(identity,JSON.stringify(record),slot).changes ? 'saved ' + record.id + ' ' + source : 'duplicate';
      });
      const committed=performance.now();
      if(!verdict.startsWith('saved '))return verdict;
      return {verdict,saveTiming:{dreamId:record.id,createdAtUtc:record.createdAt,sourceHead:head,source:record.source,
        reservationAndGenerationMs:finalStarted-started,finalResourceCheckMs:finalEnded-finalStarted,
        atomicJournalWriteMs:committed-commitStarted,totalAfterInitialPermissionMs:committed-started}};
    }catch(e){
      if(e?.message!==COMPASS_UNKNOWN)throw e;
      releaseLegacySlot();
      return 'held';
    }
  } finally { db.close(); }
}

// Keep the existing collector contract for callers that only need its verdict.
export async function collectWithTiming(options) {
  const result=await collectMeasured(options);
  return typeof result==='string'?{verdict:result,saveTiming:null}:result;
}
export async function collect(options) {
  return (await collectWithTiming(options)).verdict;
}

// Timing is a local observation of the matching current saved record, never
// a renderer or headset latency. A historical tally cannot retain fresh timing.
export function dreamSaveTimingForCurrentReport(value,counts,state,head) {
  if(state!=='SAVED'||!counts||!value||typeof head!=='string'||head.length!==40||!/^[a-f0-9]+$/.test(head)||
     value.sourceHead!==head||![MODEL,'procedural'].includes(value.source)||counts.latestSource!==value.source||
     typeof value.createdAtUtc!=='string'||typeof value.dreamId!=='string'||
     !Number.isSafeInteger(counts.matching)||counts.matching<=0||
     !Number.isSafeInteger(counts.localMatching)||counts.localMatching<0||counts.localMatching>counts.matching||
     (value.source===MODEL?counts.localMatching===0:counts.localMatching===counts.matching))return null;
  const createdAt=Date.parse(value.createdAtUtc);
  if(!Number.isFinite(createdAt)||createdAt<0||new Date(createdAt).toISOString()!==value.createdAtUtc||
     counts.latest!==createdAt||value.dreamId!=='DB-3790-'+Math.floor(createdAt/period))return null;
  const names=['reservationAndGenerationMs','finalResourceCheckMs','atomicJournalWriteMs','totalAfterInitialPermissionMs'];
  if(names.some(name=>!Number.isFinite(value[name])||value[name]<0||value[name]>86_400_000)||
     value.totalAfterInitialPermissionMs+0.001<value.reservationAndGenerationMs+value.finalResourceCheckMs+value.atomicJournalWriteMs)return null;
  return Object.freeze({dreamId:value.dreamId,createdAtUtc:value.createdAtUtc,sourceHead:head,source:value.source,
    ...Object.fromEntries(names.map(name=>[name,Math.round(value[name]*1000)/1000]))});
}

// Only read back metadata from the existing bounded journal. Never export text.
export function readDreamCounts(file, head) {
  const db = new DatabaseSync(file, {readOnly:true});
  try {
    db.exec('PRAGMA trusted_schema=OFF');
    db.exec('BEGIN'); // one read-only snapshot for contract validation and counts
    const tagged=validateCompassHistory(db);
    const profileId=COMPASS_PROFILE.schemaVersion+':'+COMPASS_PROFILE.familyId;
    const rows = db.prepare(tagged ? 'SELECT ideas.slot,identity,record,p.profile AS pilotProfile,p.state AS pilotState FROM ideas LEFT JOIN dream_pilot_slots_v2 p ON p.slot=ideas.slot WHERE record IS NOT NULL ORDER BY ideas.slot DESC' : 'SELECT slot,identity,record FROM ideas WHERE record IS NOT NULL ORDER BY slot DESC').iterate();
    let total=0,totalLocal=0,lastLocal=null,totalTyped=0,lastTyped=null,typed=0,typedMatching=0,typedLatest=null;
    let saved = 0, matching = 0, latest = null, latestSource = null, local = 0, localMatching = 0;
    for (const {slot,identity,record,pilotProfile,pilotState} of rows) {
      let entry;
      try { entry = JSON.parse(record); } catch { continue; }
      if (!entry) continue;
      const at = Date.parse(entry.createdAt);
      if (!Number.isSafeInteger(slot) || Math.floor(at/period) !== slot || entry.id !== 'DB-3790-' + slot
        || entry.status !== 'concept' || !entry.interaction || !entry.test) continue;
      const typedConcept=pilotProfile===profileId && pilotState==='SAVED' && entry.source===COMPASS_MODEL && isCompassPilotRecord(entry,identity,slot);
      if (typedConcept) {
        // Separate pilot chronology: legacy source, latest, and 48-row window remain exact.
        totalTyped++; lastTyped ??= at;
        if (typed<48) { typed++; if (entry.head===head) {typedMatching++; typedLatest ??= at;} }
        continue;
      }
      if (pilotProfile!==undefined && pilotProfile!==null) continue;
      if (!['procedural', MODEL].includes(entry.source)) continue;
      total++;
      if (entry.source === MODEL) { totalLocal++; lastLocal ??= at; }
      if (saved >= 48) continue;
      saved++;
      if (entry.source === MODEL) {
        local++;
        if (entry.head === head) localMatching++;
      }
      if (entry.head === head) {
        matching++;
        // Same selected legacy row, not the separately aggregated local history.
        if (latest === null) {
          latest = at;
          // Keep historical counts and chronology, but only the producer's exact
          // primitive UTC field can bind fresh timing. Do not borrow an older row.
          latestSource = typeof entry.createdAt === 'string'
            && new Date(at).toISOString() === entry.createdAt ? entry.source : null;
        }
      }
    }
    db.exec('COMMIT');
    return {saved,matching,latest,latestSource,local,localMatching,total,totalLocal,lastLocal,...(totalTyped?{typed,typedMatching,typedLatest,totalTyped,lastTyped,totalAllConcepts:total+totalTyped}:{})};
  } finally { db.close(); }
}

// Reuse a verified snapshot only for an unchanged journal on the same build.
// Do not create the database on an idle hold or export proposal text.
let cache;
export async function journalCounts(dir,head) {
  const file=join(dir,'spatial-dream-bubble-v1.sqlite');
  const maybe = path => lstat(path,{bigint:true}).catch(e=>{
    if (e.code !== 'ENOENT') throw e;
  });
  const parent=await maybe(dir);
  if (parent && (!parent.isDirectory() || parent.isSymbolicLink())) throw Error('unsafe directory');
  const stat=await maybe(file);
  if (!stat) return {saved:0,matching:0,local:0,localMatching:0,total:0,totalLocal:0};
  if (!stat.isFile() || stat.nlink !== 1n) throw Error('unsafe journal');
  const key=[file,head,stat.ino,stat.size,stat.mtimeNs,stat.ctimeNs].join('|');
  const wal=await maybe(file+'-wal');
  if (!wal && cache?.key===key) return cache.counts;
  const counts=readDreamCounts(file,head);
  cache=wal ? undefined : {key,counts};
  return counts;
}

export function governorHold(g) {
  if (g?.active===true || g?.prepareLeaseActive===true) return 'GAME';
  if (g?.nativeProbeCustodyHeld===true) return 'PROBE';
  const age=Date.now()-Date.parse(g?.updatedAtUtc);
  if (!Number.isFinite(age) || age<0 || age>30000) return 'STALE_GOVERNOR';
  if (g.overrideMode!=='AUTO') return 'OVERRIDE';
  if (g.dependencyObservationKnown!==true) return 'DEPENDENCY';
  if (g.gpuAfter?.utilizationGpuPercent>=20 || g.vramPressure===true || (Number.isFinite(g.gpuAfter?.memoryFreeMiB) && g.gpuAfter.memoryFreeMiB<4096)) return 'GPU';
  return 'GOVERNOR';
}

// Historical fallback is metadata only. Never turn an impossible fixture tally into observed progress.
function historicalTypedCounts(prior,now=Date.now()) {
  const {total,totalTyped,lastTyped,totalAllConcepts}=prior;
  const countAt=prior.countAt ?? prior.at;
  return Number.isSafeInteger(total)&&total>=0&&Number.isSafeInteger(totalTyped)&&totalTyped>=1&&totalTyped<=8
    &&Number.isSafeInteger(totalAllConcepts)&&totalAllConcepts===total+totalTyped
    &&Number.isSafeInteger(prior.at)&&prior.at>0&&prior.at<=now
    &&Number.isSafeInteger(countAt)&&countAt>0&&countAt<=prior.at
    &&Number.isSafeInteger(lastTyped)&&lastTyped>0&&lastTyped<=countAt
    ? {totalTyped,lastTyped,totalAllConcepts}: {};
}
// Diagnostic only: these counters are bounded by the existing final-check
// retry loop; no new observation, shorter window, or permission reuse.
const FINAL_CHECK_FIELDS_V1 = ['sampleWaitMs','workerIdleMs','governorFileMs','directObservationMs','otherCheckMs'];
async function timedFinalStepV1(timing,key,run,clock=()=>performance.now()) {
  const started=clock();
  try { return await run(); }
  finally { timing[key]+=clock()-started; }
}
export async function measureFinalResourceCheckV1({wait,check,state,signal,clock=()=>performance.now()}) {
  const timing={attempts:0,workerCalls:0,governorReads:0,directObservations:0,
    sampleWaitMs:0,workerIdleMs:0,governorFileMs:0,directObservationMs:0,otherCheckMs:0};
  for(let i=0;i<5;i++) {
    timing.attempts++;
    await timedFinalStepV1(timing,'sampleWaitMs',wait,clock);
    const before=clock();
    const prior=timing.workerIdleMs+timing.governorFileMs+timing.directObservationMs;
    const final=await check(timing);
    const substeps=timing.workerIdleMs+timing.governorFileMs+timing.directObservationMs-prior;
    timing.otherCheckMs+=Math.max(0,clock()-before-substeps);
    if(final || state()!=='CPU' || signal.aborted) return {final,timing};
  }
  return {final:null,timing};
}
export function finalCheckBreakdownForCurrentReportV1(value,saveTiming) {
  // A successful check can reach the worker/governor reads only once:
  // prior loop iterations retry solely on the early CPU hold. The direct
  // observation path needs both worker checks and a single fresh observation.
  if(!value||!saveTiming||!Number.isInteger(value.attempts)||value.attempts<1||value.attempts>5||
    value.governorReads!==1||![0,1].includes(value.directObservations)||
    value.workerCalls!==1+value.directObservations) return null;
  if(FINAL_CHECK_FIELDS_V1.some(k=>!Number.isFinite(value[k])||value[k]<0||value[k]>86_400_000))return null;
  if(value.directObservations===0&&value.directObservationMs!==0)return null;
  // A real timer can wake fractionally early. This diagnostic check omits
  // impossible timing records, never admits a resource grant or alters sleep.
  if(value.sampleWaitMs<1490*value.attempts)return null;
  const sum=FINAL_CHECK_FIELDS_V1.reduce((total,k)=>total+value[k],0);
  const outer=saveTiming.finalResourceCheckMs;
  if(!Number.isFinite(outer)||outer<0||outer>86_400_000||sum>outer+0.01)return null;
  // The outer collector clock covers wrappers and timer bookkeeping; tiny
  // negative rounding differences are tolerated but never exposed as elapsed time.
  const residualMs=Math.max(0,outer-sum);
  return Object.freeze({attempts:value.attempts,workerCalls:value.workerCalls,governorReads:value.governorReads,
    directObservations:value.directObservations,...Object.fromEntries(FINAL_CHECK_FIELDS_V1.map(k=>[k,Math.round(value[k]*1000)/1000])),
    residualMs:Math.round(residualMs*1000)/1000});
}

async function report(root,head,state,counts,stats) {
  const path = join(root,'status','spatial-dream-bubble-v1.json');
  const saveTiming=dreamSaveTimingForCurrentReport(stats.saveTiming,counts,state,head);
  const reportStats={...stats};delete reportStats.saveTiming;delete reportStats.finalCheckBreakdown;
  if(saveTiming) {
    reportStats.saveTiming=saveTiming;
    const breakdown=finalCheckBreakdownForCurrentReportV1(stats.finalCheckBreakdown,saveTiming);
    if(breakdown)reportStats.finalCheckBreakdown=breakdown;
  }
  // Preserve the previous tally as explicitly historical on a read error.
  if (!counts) {
    try {
      const prior=JSON.parse(await readFile(path,'utf8'));
      const {total,totalLocal,lastLocal}=prior;
      counts={total,totalLocal,lastLocal,...historicalTypedCounts(prior),countAt:prior.countAt ?? prior.at};
    } catch { /* no verified prior tally */ }
  }
  const temp = path + '.' + randomUUID();
  await writeFile(temp,JSON.stringify({head,state,at:Date.now(),...counts,stats:reportStats}),{flag:'wx'});
  try { await rename(temp,path); }
  finally { await unlink(temp).catch(()=>{}); }
}

// The publisher and other maintenance work can land on the same second
// every minute. Move the sampling window, without polling more frequently.
export function sampleDelay(index) {
  return ((index * 17) % 53) * 1000;
}
let running = false, next = 0, sampleIndex = 0;
export async function offerDream({ root, head, signal, workerIdle }) {
  if (running || signal.aborted || Date.now() < next || process.platform !== 'win32') return;
  running = true;
  next = Date.now() + 120000;
  let state = 'HELD', verifiedDir, counts;
  const stats={samples:0,quietSamples:0,minMean:100,minPeak:100,observations:0};
  try {
    const dir = getRuntimePath('dreams');
    if (resolve(root,'memory') !== dir) { state='ROOT'; return; }
    verifiedDir = dir;
    const delay = sampleDelay(sampleIndex++);
    if (delay) await sleep(delay, null, {signal});
    if (signal.aborted) return;
    let last = cpu(), probes=0;
    const check = async timing => {
      const current = cpu(), previous = last;
      last = current;
      if (signal.aborted) return null;
      if (os.freemem() < 4 * 1024 ** 3) { state='RAM'; return null; }
      const room=samplerCapacity(previous,current,stats);
      if (!room) { state='CPU'; return null; }
      if(timing)timing.workerCalls++;
      if (!(timing?await timedFinalStepV1(timing,'workerIdleMs',workerIdle):await workerIdle())) { state='WORKER'; return null; }
      let g;
      try {
        const readGovernor=async()=>JSON.parse((await readFile(join(root,'vr','vr-resource-governor-current.json'),'utf8')).replace(/^\uFEFF/,''));
        if(timing)timing.governorReads++;
        g=timing?await timedFinalStepV1(timing,'governorFileMs',readGovernor):await readGovernor();
      } catch { /* Direct CPU admission still requires a fresh, independent observation. */ }
      if (eligible(g)) {
        if (room==='quiet' && probes===0) return g;
      } else stats.inventoryHold=g ? governorHold(g) : 'GOVERNOR_READ';
      const age=Date.now()-Date.parse(g?.updatedAtUtc);
      if (age>=0 && age<=30000) {
        if (g.active===true || g.prepareLeaseActive===true || ['GAMING','COOLDOWN','PREPARING'].includes(g.phase)) {
          state='GAME'; return null;
        }
        if (g.overrideMode && g.overrideMode!=='AUTO') { state='OVERRIDE'; return null; }
        if (g.vramPressure===true || g.gpuAfter?.utilizationGpuPercent>=20 || (Number.isFinite(g.gpuAfter?.memoryFreeMiB) && g.gpuAfter.memoryFreeMiB<4096)) {
          state='GPU'; return null;
        }
      }
      // A watcher file can be unavailable during a model inventory probe.
      // Use the governor's own fresh CPU observation, never simulated GPU data.
      state='GOVERNOR';
      if (probes>=2 || signal.aborted) return null;
      probes++;
      stats.observations++;
      let observation;
      try {
        if(timing)timing.directObservations++;
        observation=timing?await timedFinalStepV1(timing,'directObservationMs',()=>observeCpu(signal)):await observeCpu(signal);
      }
      catch { state='GOVERNOR_READ'; return null; }
      if (observation?.signalActive===true || observation?.preparePending===true) {
        state='GAME'; return null;
      }
      if (!idleObservation(observation) || signal.aborted) return null;
      if(timing)timing.workerCalls++;
      if (!(timing?await timedFinalStepV1(timing,'workerIdleMs',workerIdle):await workerIdle())) { state='WORKER'; return null; }
      if (os.freemem()<4*1024**3) { state='RAM'; return null; }
      last=cpu();
      return observation;
    };
    // Sample discrete windows. Never average a busy interval into a quiet
    // interval or carry a grant over from an earlier attempt.
    for (let attempt=0; attempt<16; attempt++) {
      if (attempt) {
        await sleep(1700,null,{signal});
        last=cpu();
      }
      await sleep(1500,null,{signal});
      const initial=await check();
      if (!permitted(initial,Date.now())) {
        if (state==='CPU' && !signal.aborted) continue;
        return;
      }
      state = 'JOURNAL';
      await mkdir(dir,{recursive:true});
      const file = join(dir,'spatial-dream-bubble-v1.sqlite');
      const stat = await lstat(file).catch(e => { if (e.code !== 'ENOENT') throw e; });
      if ((await lstat(dir)).isSymbolicLink() || (stat && (!stat.isFile() || stat.nlink !== 1))) return;
      let first = true, finalCheckBreakdown;
      const {verdict,saveTiming} = await collectWithTiming({ file, head, signal, check:async () => {
        if (first) { first = false; return initial; }
        // A burst immediately after the first observation must not cause
        // more process launches. Re-sample before the second observation.
        const result=await measureFinalResourceCheckV1({
          wait:()=>sleep(1500,null,{signal}),check,state:()=>state,signal});
        finalCheckBreakdown=result.timing;
        return result.final;
      } });
      if (verdict==='held' && state==='CPU' && probes===0 && !signal.aborted) continue;
      cache=undefined;
      if (verdict !== 'held') {
        if(saveTiming) {
          stats.saveTiming=saveTiming;
          stats.finalCheckBreakdown=finalCheckBreakdown;
        }
        state = verdict.startsWith('saved ') ? 'SAVED'
          : verdict === 'duplicate' ? 'DUPLICATE' : 'SLOT_USED';
        next = (Math.floor(Date.now()/period)+1)*period;
      }
      if (verdict !== 'already attempted') console.info('Dream Bubble',verdict);
      return;
    }
  } finally {
    try {
      if (verifiedDir && !signal.aborted) {
        try { counts=await journalCounts(verifiedDir,head); }
        catch { state='JOURNAL'; }
      }
      if (!signal.aborted) await report(root,head,state,counts,stats);
    }
    finally { running = false; }
  }
}
