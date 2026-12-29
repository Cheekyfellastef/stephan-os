import { generateDream, MODEL } from './dreamLanguage.mjs';
import { randomUUID } from 'node:crypto';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { mkdir, readFile, lstat, rename, writeFile, unlink } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { DatabaseSync } from 'node:sqlite';
import { getRuntimePath } from '../../shared/agents/runtimeBoundaryRegistry.mjs';
import { isParallelSeedLocalWorkAllowedV1 } from '../../shared/runtime/seedCanopyParallelResourceV1.mjs';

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
export async function collect({ file, head, check, signal, now = Date.now }) {
  const initial = await check();
  if (!permitted(initial, now()) || signal.aborted) return 'held';
  const db = new DatabaseSync(file);
  const slot = Math.floor(now()/period);
  try {
    db.exec('CREATE TABLE IF NOT EXISTS ideas(slot INTEGER PRIMARY KEY, identity TEXT UNIQUE, record TEXT)');
    if (!db.prepare('INSERT OR IGNORE INTO ideas(slot) VALUES (?)').run(slot).changes) return 'already attempted';
    // No outside inference or GPU allocation. Admission uses read-only observations. Avoid the latest
    // saved sentences. The unique identity index protects the full history.
    const n = db.prepare('SELECT count(*) AS n FROM ideas').get().n - 1;
    const category = categories[n % categories.length];
    const recent = db.prepare('SELECT record FROM ideas WHERE record IS NOT NULL ORDER BY slot DESC LIMIT 48').all();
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
    const final = await check();
    if (!permitted(final, now()) || signal.aborted || Math.floor(now()/period) !== slot) {
      // This invocation inserted the reservation. Release only an empty slot
      // so a later eligible tick can resume without deleting saved concepts.
      db.prepare('DELETE FROM ideas WHERE slot=? AND identity IS NULL AND record IS NULL').run(slot);
      return 'held';
    }
    const identity = identityFor(idea);
    const record = { id:'DB-3790-' + slot, createdAt:new Date(now()).toISOString(), head,
      source, category, status:'concept', ...idea };
    return db.prepare('UPDATE OR IGNORE ideas SET identity=?,record=? WHERE slot=? AND record IS NULL')
      .run(identity,JSON.stringify(record),slot).changes ? 'saved ' + record.id + ' ' + source : 'duplicate';
  } finally { db.close(); }
}

// Only read back metadata from the existing bounded journal. Never export text.
export function readDreamCounts(file, head) {
  const db = new DatabaseSync(file, {readOnly:true});
  try {
    db.exec('PRAGMA trusted_schema=OFF');
    const rows = db.prepare('SELECT slot,record FROM ideas WHERE record IS NOT NULL ORDER BY slot DESC').iterate();
    let total=0,totalLocal=0,lastLocal=null;
    let saved = 0, matching = 0, latest = null, local = 0, localMatching = 0;
    for (const {slot,record} of rows) {
      let entry;
      try { entry = JSON.parse(record); } catch { continue; }
      if (!entry) continue;
      const at = Date.parse(entry.createdAt);
      if (!Number.isSafeInteger(slot) || Math.floor(at/period) !== slot || entry.id !== 'DB-3790-' + slot
        || entry.status !== 'concept' || !['procedural', MODEL].includes(entry.source) || !entry.interaction || !entry.test) continue;
      total++;
      if (entry.source === MODEL) { totalLocal++; lastLocal ??= at; }
      if (saved >= 48) continue;
      saved++;
      if (entry.source === MODEL) {
        local++;
        if (entry.head === head) localMatching++;
      }
      if (entry.head === head) { matching++; latest ??= at; }
    }
    return {saved,matching,latest,local,localMatching,total,totalLocal,lastLocal};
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

async function report(root,head,state,counts,stats) {
  const path = join(root,'status','spatial-dream-bubble-v1.json');
  // Preserve the previous tally as explicitly historical on a read error.
  if (!counts) {
    try {
      const prior=JSON.parse(await readFile(path,'utf8'));
      const {total,totalLocal,lastLocal}=prior;
      counts={total,totalLocal,lastLocal,countAt:prior.countAt ?? prior.at};
    } catch { /* no verified prior tally */ }
  }
  const temp = path + '.' + randomUUID();
  await writeFile(temp,JSON.stringify({head,state,at:Date.now(),...counts,stats}),{flag:'wx'});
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
    const check = async () => {
      const current = cpu(), previous = last;
      last = current;
      if (signal.aborted) return null;
      if (os.freemem() < 4 * 1024 ** 3) { state='RAM'; return null; }
      const room=samplerCapacity(previous,current,stats);
      if (!room) { state='CPU'; return null; }
      if (!await workerIdle()) { state='WORKER'; return null; }
      let g;
      try {
        g=JSON.parse((await readFile(join(root,'vr','vr-resource-governor-current.json'),'utf8')).replace(/^\uFEFF/,''));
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
      try { observation=await observeCpu(signal); }
      catch { state='GOVERNOR_READ'; return null; }
      if (observation?.signalActive===true || observation?.preparePending===true) {
        state='GAME'; return null;
      }
      if (!idleObservation(observation) || signal.aborted) return null;
      if (!await workerIdle()) { state='WORKER'; return null; }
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
      let first = true;
      const verdict = await collect({ file, head, signal, check:async () => {
        if (first) { first = false; return initial; }
        // A burst immediately after the first observation must not cause
        // more process launches. Re-sample before the second observation.
        for (let i=0;i<5;i++) {
          await sleep(1500,null,{signal});
          const final=await check();
          if (final || state!=='CPU' || signal.aborted) return final;
        }
        return null;
      } });
      if (verdict==='held' && state==='CPU' && probes===0 && !signal.aborted) continue;
      cache=undefined;
      if (verdict !== 'held') {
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
