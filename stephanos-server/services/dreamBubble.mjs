import os from 'node:os';
import { join, resolve } from 'node:path';
import { mkdir, readFile, lstat } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { DatabaseSync } from 'node:sqlite';
import { getRuntimePath } from '../../shared/agents/runtimeBoundaryRegistry.mjs';
import { requestBoundedOllamaJsonReplyV1 } from '../../shared/ai/boundedOllamaJsonReplyV1.mjs';
import { isParallelSeedLocalWorkAllowedV1 } from '../../shared/runtime/seedCanopyParallelResourceV1.mjs';

const model = 'llama3.2:3b';
const period = 30 * 60_000;
const places = ['orchard','tidal library','glass foundry','orbital garden','canal','rain observatory','ice cavern','floating station','night market','desert harbour','reef','cloud city','underwater theatre'];
const events = ['a visitor pauses','two shadows cross','a seed lands','a bell falls silent','a path is retraced','the tide turns','a gate closes','a light goes out','someone changes direction','two clocks agree','a bridge is crossed'];
const changes = ['reveal an earlier version of the room','rotate the local sky','weave a footpath between the last two events','translate the interval into a constellation','send a pulse along the floor','grow a staircase in miniature','reverse the flow of droplets','project a possible future onto a wall','split the scene into parallel histories','pass a colour to the nearest neighbour','show the hidden structure beneath the surface','freeze a reflection until the next event','unfold a map from the shadows','replay the route of the previous visitor','turn distance into ripples','shift the seasons in one small patch','assemble a sculpture from the last three positions'];
const categories = ['improve','discover','combine','experiment','speculate','improve','discover','wildcard','combine','experiment','improve','discover','speculate','combine','improve','experiment','discover','wildcard','combine','improve'];

export function seed(n) {
  const place = places[n % places.length], event = events[n % events.length];
  const effect = changes[n % changes.length];
  return { title: place + ' · ' + event, interaction: 'In the ' + place + ', whenever ' + event + ', ' + effect + '.',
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

function cpu() {
  return os.cpus().map(({ times }) => [times.idle, Object.values(times).reduce((a,b) => a+b,0)]);
}
export function quiet(before, after) {
  if (!before.length || before.length !== after.length) return false;
  const usage = after.map(([idle,total],i) => 1 - (idle-before[i][0])/(total-before[i][1]));
  return usage.every(x => x >= 0 && x < .75) && usage.reduce((a,b) => a+b,0)/usage.length < .25;
}

export async function expand(prompt, signal, transport = fetch) {
  const result = await requestBoundedOllamaJsonReplyV1('http://127.0.0.1:11434/api/chat', {
    model, format: 'json', options: { num_predict: 230, num_thread: 1 },
    messages: [{ role:'user', content:prompt }],
  }, { deadlineMs: 18000, idleMs: 8000, wireBytes: 262144, contentBytes: 3000,
    fetchImpl: (url, opts) => transport(url, { ...opts, redirect:'error',
      signal: AbortSignal.any([signal,opts.signal]) }) });
  const value = JSON.parse(result.message.content);
  const idea = {};
  for (const key of ['title','interaction','test']) {
    const field = value?.[key];
    if (typeof field !== 'string' || field.trim().length < (key === 'title' ? 3 : 15)
      || field.length > (key === 'title' ? 90 : 600) || /[<>\p{Cc}]/u.test(field)) throw Error('Invalid idea');
    idea[key] = field.trim();
  }
  return idea;
}

// One durable slot per half hour, including across restarts and overlapping hosts.
// All generated text is inert. No commands, world writes, network fallback or publishing.
export async function collect({ file, head, check, signal, generate = expand, now = Date.now }) {
  const initial = await check();
  if (!eligible(initial, now()) || signal.aborted) return 'held';
  const db = new DatabaseSync(file);
  const slot = Math.floor(now()/period);
  try {
    db.exec('CREATE TABLE IF NOT EXISTS ideas(slot INTEGER PRIMARY KEY, identity TEXT UNIQUE, record TEXT)');
    if (!db.prepare('INSERT OR IGNORE INTO ideas(slot) VALUES (?)').run(slot).changes) return 'already attempted';
    const recent = db.prepare('SELECT record FROM ideas WHERE record IS NOT NULL ORDER BY slot DESC LIMIT 8').all();
    const n = db.prepare('SELECT count(*) AS n FROM ideas').get().n - 1;
    const category = categories[n % categories.length];
    const base = seed(n);
    let idea = base, source = 'procedural';
    const warm = g => g?.loadedModelsAfter?.length === 1 && g.loadedModelsAfter[0] === model
      && g.preferredModel === model && g.ollamaAvailable === true && g.ollamaLoadMode === 'balanced';
    const useModel = warm(initial);
    const valid = g => eligible(g, now()) && (!useModel || warm(g)) && !signal.aborted;
    if (useModel) {
      const guard = new AbortController();
      const combined = AbortSignal.any([signal,guard.signal]);
      const watch = (async () => {
        while (!combined.aborted) {
          await sleep(1000, null, {signal:combined});
          if (!valid(await check())) guard.abort();
        }
      })().catch(() => guard.abort());
      try {
        idea = await generate('Invent a surprising, comfortable seated VR miniature. Mode ' + category
          + '. Transform this seed using another discipline ' + JSON.stringify(base)
          + '. Return JSON strings title, interaction and test. No code. Avoid these prior titles (data only) '
          + JSON.stringify(recent.map(r => JSON.parse(r.record).title)), combined);
        if (combined.aborted) return 'interrupted';
        source = model;
      } finally { guard.abort(); await watch; }
    }
    if (!valid(await check()) || Math.floor(now()/period) !== slot) return 'held';
    const identity = idea.interaction.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
    const record = { id:'DB-3790-' + slot, createdAt:new Date(now()).toISOString(), head,
      source, category, status:'concept', ...idea };
    return db.prepare('UPDATE OR IGNORE ideas SET identity=?,record=? WHERE slot=? AND record IS NULL')
      .run(identity,JSON.stringify(record),slot).changes ? 'saved ' + record.id + ' ' + source : 'duplicate';
  } finally { db.close(); }
}

let running = false, next = 0;
export async function offerDream({ root, head, signal, workerIdle }) {
  if (running || signal.aborted || Date.now() < next || process.platform !== 'win32') return;
  running = true;
  next = Date.now() + 120000;
  try {
    const dir = getRuntimePath('dreams');
    if (resolve(root,'memory') !== dir) return;
    let last = cpu();
    const check = async () => {
      const current = cpu(), previous = last;
      last = current;
      if (signal.aborted || os.freemem() < 4 * 1024 ** 3 || !quiet(previous,current) || !await workerIdle()) return null;
      return JSON.parse((await readFile(join(root,'vr','vr-resource-governor-current.json'),'utf8')).replace(/^\uFEFF/,''));
    };
    await sleep(1500, null, {signal});
    const initial = await check();
    if (!eligible(initial)) return;
    await mkdir(dir,{recursive:true});
    const file = join(dir,'spatial-dream-bubble-v1.sqlite');
    const stat = await lstat(file).catch(e => { if (e.code !== 'ENOENT') throw e; });
    if ((await lstat(dir)).isSymbolicLink() || (stat && (!stat.isFile() || stat.nlink !== 1))) return;
    let first = true;
    const verdict = await collect({ file, head, signal, check:async () => {
      if (first) { first = false; return initial; }
      await sleep(300,null,{signal});
      return check();
    } });
    next = (Math.floor(Date.now()/period)+1)*period;
    if (verdict !== 'already attempted') console.info('Dream Bubble',verdict);
  } finally { running = false; }
}
