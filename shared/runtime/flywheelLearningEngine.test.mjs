import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';

const originalGlobals = new Map(
  ['localStorage', 'document', 'window', 'setInterval'].map(name => [
    name,
    Object.getOwnPropertyDescriptor(globalThis, name),
  ]),
);
const stored = new Map();
const globals = {
  localStorage: {
    getItem: key => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, String(value)),
  },
  document: { title: 'Learning behavior test' },
  window: { location: { href: 'http://localhost/apps/stephanos-ai/' } },
  setInterval: () => Symbol('isolated-observation-timer'),
};
for (const [name, value] of Object.entries(globals)) {
  Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
}

const { FlywheelLearningEngine } = await import('./flywheelLearningEngine.mjs');

beforeEach(() => stored.clear());
after(() => {
  for (const [name, descriptor] of originalGlobals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else delete globalThis[name];
  }
});

test('first recorded action creates an observation and records the requested file edit', () => {
  const engine = new FlywheelLearningEngine();

  assert.doesNotThrow(() => engine.trackFileEdit('example.mjs', 'modify'));
  const observations = [...engine.observations.values()].flat();
  assert.equal(observations.length, 1);
  assert.equal(observations[0].recentActions.length, 1);
  assert.deepEqual(observations[0].recentActions[0].context, { filePath: 'example.mjs', editType: 'modify' });
  assert.equal(observations[0].recentActions[0].type, 'file_edit');
  assert.equal(engine.getMetrics().fileEditFrequency.total, 1);
});

test('a stale observation rolls over and the action goes into the new window', () => {
  const engine = new FlywheelLearningEngine();
  const previous = { timestamp: '2000-01-01T00:00:00.000Z', recentActions: [] };
  engine.observations.set('previous-session', [previous]);

  engine.recordAction('open_workspace', { workspace: 'mission-cockpit' });

  assert.equal(engine.observations.size, 2);
  assert.deepEqual(previous.recentActions, []);
  const current = [...engine.observations.values()].at(-1).at(-1);
  assert.equal(current.recentActions.length, 1);
  assert.equal(current.recentActions[0].type, 'open_workspace');
});

test('subsequent actions reuse the latest active window instead of the oldest session', () => {
  const engine = new FlywheelLearningEngine();
  const previous = { timestamp: '2000-01-01T00:00:00.000Z', recentActions: [] };
  const current = { timestamp: new Date().toISOString(), recentActions: [] };
  engine.observations.set('previous-session', [previous]);
  engine.observations.set('current-session', [current]);

  engine.recordAction('open_file', { filePath: 'one.mjs' });
  engine.recordAction('close_file', { filePath: 'one.mjs' });

  assert.equal(engine.observations.size, 2);
  assert.deepEqual(previous.recentActions, []);
  assert.deepEqual(current.recentActions.map(action => action.type), ['open_file', 'close_file']);
});

test('empty metrics are numeric zero and an empty time distribution', () => {
  const metrics = new FlywheelLearningEngine().getMetrics();

  assert.deepEqual(metrics.fileEditFrequency, { total: 0, uniqueFiles: 0 });
  assert.deepEqual(metrics.timeDistribution, {});
});

test('Map-backed edit counts are summed as numbers', () => {
  const engine = new FlywheelLearningEngine();
  engine._fileEditCounts = new Map([['first.mjs', 3], ['second.mjs', 4]]);

  assert.deepEqual(engine.getMetrics().fileEditFrequency, { total: 7, uniqueFiles: 2 });
});

test('time distribution consumes an ordinary iterable without Iterator Helpers', () => {
  const engine = new FlywheelLearningEngine();
  engine._timeByArea = new Map([['coding', 3_600_000], ['review', 1_800_000]]);
  engine._timeByArea.entries = function* entries() {
    yield ['coding', 3_600_000];
    yield ['review', 1_800_000];
  };
  const entries = engine._timeByArea.entries();
  Object.defineProperty(entries, 'map', { value: undefined });
  engine._timeByArea.entries = () => entries;

  assert.deepEqual(engine.getMetrics().timeDistribution, {
    coding: { totalMs: 3_600_000, formatted: '1h 0m' },
    review: { totalMs: 1_800_000, formatted: '30m 0s' },
  });
});

test('time-sink percentages use the total across all tracked areas', () => {
  const engine = new FlywheelLearningEngine();
  engine._timeByArea = new Map([['coding', 3_600_000], ['review', 1_800_000], ['navigation', 600_000]]);

  const sinks = engine._detectTimeSinks();

  assert.deepEqual(sinks.map(({ area, percentage }) => ({ area, percentage })), [
    { area: 'coding', percentage: 60 },
    { area: 'review', percentage: 30 },
  ]);
  assert.ok(sinks.every(sink => Number.isFinite(sink.percentage)));
});

test('zero tracked duration does not produce a time-sink percentage', () => {
  const engine = new FlywheelLearningEngine();
  engine._timeByArea = new Map([['idle', 0]]);

  assert.deepEqual(engine._detectTimeSinks(), []);
});

test('denied browser storage does not abort learning initialization', t => {
  const warnings = [];
  t.mock.method(console, 'warn', (...args) => warnings.push(args[0]));
  t.mock.method(globals.localStorage, 'getItem', () => {
    throw new Error('Storage access denied');
  });

  const engine = new FlywheelLearningEngine();

  assert.ok(engine.observationInterval);
  assert.deepEqual(engine.getMetrics().fileEditFrequency, { total: 0, uniqueFiles: 0 });
  assert.ok(warnings.some(message => message.includes('Daily analysis marker unavailable')));
});

test('full browser storage does not abort learning initialization', t => {
  const warnings = [];
  t.mock.method(console, 'warn', (...args) => warnings.push(args[0]));
  t.mock.method(globals.localStorage, 'setItem', () => {
    throw new Error('Storage quota exceeded');
  });

  const engine = new FlywheelLearningEngine();

  assert.ok(engine.observationInterval);
  assert.deepEqual(engine.getMetrics().timeDistribution, {});
  assert.ok(warnings.some(message => message.includes('Daily analysis marker unavailable')));
});

test('an immediate reload preserves file edits, elapsed time, and action history', () => {
  const engine = new FlywheelLearningEngine();

  engine.trackFileEdit('example.mjs');
  engine.trackTimeSpent('coding', 1_800_000);
  const reloaded = new FlywheelLearningEngine();

  assert.deepEqual(reloaded.getMetrics().fileEditFrequency, { total: 1, uniqueFiles: 1 });
  assert.deepEqual(reloaded.getMetrics().timeDistribution, {
    coding: { totalMs: 1_800_000, formatted: '30m 0s' },
  });
  const actions = [...reloaded.observations.values()].flat().flatMap(observation => observation.recentActions);
  assert.deepEqual(actions.map(action => action.type), ['file_edit', 'time_spent']);
  assert.deepEqual(actions.map(action => action.context), [
    { filePath: 'example.mjs', editType: 'modify' },
    { area: 'coding', duration: 1_800_000 },
  ]);
});

test('each action persists its counter and history together in one snapshot', t => {
  const engine = new FlywheelLearningEngine();
  const snapshots = [];
  t.mock.method(globals.localStorage, 'setItem', (key, value) => {
    stored.set(key, String(value));
    if (key === 'stephanos_flywheel_observations') snapshots.push(JSON.parse(value));
  });

  engine.trackFileEdit('example.mjs');
  engine.trackTimeSpent('coding', 5_000);

  assert.equal(snapshots.length, 2);
  assert.equal(snapshots[0]._fileEditCounts['example.mjs'], 1);
  assert.equal(Object.values(snapshots[0].observations).flat()[0].recentActions[0].type, 'file_edit');
  assert.equal(snapshots[1]._timeByArea.coding, 5_000);
  assert.equal(Object.values(snapshots[1].observations).flat()[0].recentActions.at(-1).type, 'time_spent');
});

test('direct actions and automatic observation captures remain durable', () => {
  const engine = new FlywheelLearningEngine();
  engine.recordAction('open_workspace', { workspace: 'mission-cockpit' });
  engine.captureCurrentState();

  const reloaded = new FlywheelLearningEngine();
  const observations = [...reloaded.observations.values()].flat();

  assert.equal(observations.length, 2);
  assert.deepEqual(observations.flatMap(observation => observation.recentActions).map(action => action.type), ['open_workspace']);
});

const learningStoreKey = 'stephanos_flywheel_observations';

test('malformed saved learning remains byte-identical through startup and in-memory activity', () => {
  const raw = '{broken';
  stored.set(learningStoreKey, raw);
  const engine = new FlywheelLearningEngine();
  assert.equal(engine.storageLoadState, 'UNAVAILABLE');
  assert.equal(stored.get(learningStoreKey), raw);
  engine.trackFileEdit('example.mjs');
  engine.captureCurrentState();
  engine.analyzePatterns();
  engine.cleanup();
  assert.equal(engine.getMetrics().fileEditFrequency.total, 1);
  assert.equal(stored.get(learningStoreKey), raw);
});

test('invalid nested saved state does not partially load, crash analysis, or replace retained bytes', () => {
  const examples = [
    { observations: { session: {} }, patterns: [], suggestions: [] },
    { observations: { session: [{ timestamp:'2026-12-01T00:00:00.000Z', recentActions: 'not an array' }] }, patterns: [], suggestions: [] },
    { observations: {}, patterns: [], suggestions: [null] },
    { observations: {}, patterns: [], suggestions: [], _fileEditCounts: { 'old.mjs': '7' } },
    { observations: {}, patterns: [], suggestions: [], _timeByArea: ['bad'] },
  ];
  for (const value of examples) {
    stored.clear();
    const raw = JSON.stringify(value);
    stored.set(learningStoreKey, raw);
    const engine = new FlywheelLearningEngine();
    assert.equal(engine.storageLoadState, 'UNAVAILABLE');
    assert.equal(engine.observations.size, 0);
    assert.equal(engine.getMetrics().fileEditFrequency.total, 0);
    assert.equal(stored.get(learningStoreKey), raw);
    engine.trackTimeSpent('coding', 5000);
    assert.equal(stored.get(learningStoreKey), raw);
  }
});

test('read failure cannot erase a previously retained valid snapshot when writes remain accessible', t => {
  const original = new FlywheelLearningEngine();
  original.trackFileEdit('existing.mjs');
  const raw = stored.get(learningStoreKey);
  const realRead = globals.localStorage.getItem;
  t.mock.method(globals.localStorage, 'getItem', key => {
    if (key === learningStoreKey) throw new Error('read unavailable');
    return realRead(key);
  });
  const engine = new FlywheelLearningEngine();
  assert.equal(engine.storageLoadState, 'UNAVAILABLE');
  engine.trackFileEdit('in-memory.mjs');
  assert.equal(stored.get(learningStoreKey), raw);
  t.mock.restoreAll();
  const reloaded = new FlywheelLearningEngine();
  assert.equal(reloaded.storageLoadState, 'READABLE');
  assert.equal(reloaded.getMetrics().fileEditFrequency.total, 1);
  reloaded.trackFileEdit('next.mjs');
  assert.equal(JSON.parse(stored.get(learningStoreKey))._fileEditCounts['next.mjs'], 1);
});

test('unreadable nested learning rows and invalid numeric map members cannot be partially adopted', () => {
  const valid = {observations:{},patterns:[],suggestions:[]};
  const row = recentActions => ({...valid,observations:{session:[{timestamp:'2026-12-01T00:00:00.000Z',recentActions}]}});
  const values = [
    {...valid,observations:[]}, {...valid,observations:{session:[null]}},
    {...valid,observations:{session:[{timestamp:'not a date'}]}},
    row([null]), row([{type:3}]), {...valid,patterns:[[]]},
    {...valid,suggestions:[{description:3}]},
    {...valid,_fileEditCounts:{'old.mjs':-1}}, {...valid,_fileEditCounts:{'old.mjs':1.5}},
    {...valid,_fileEditCounts:{'old.mjs':Number.MAX_SAFE_INTEGER+1}},
    {...valid,_timeByArea:{coding:-1}}, {...valid,_timeByArea:{coding:null}}
  ];
  for(const value of values){
    stored.clear();
    const raw=JSON.stringify(value);
    stored.set(learningStoreKey,raw);
    const engine=new FlywheelLearningEngine();
    assert.equal(engine.storageLoadState,'UNAVAILABLE');
    assert.deepEqual(engine.getMetrics().fileEditFrequency,{total:0,uniqueFiles:0});
    assert.deepEqual(engine.getMetrics().timeDistribution,{});
    engine.captureCurrentState();
    assert.equal(stored.get(learningStoreKey),raw);
  }
});

test('successful explicit recovery reload replaces provisional counters with the retained snapshot', () => {
  stored.set(learningStoreKey,'{broken');
  const engine=new FlywheelLearningEngine();
  engine.trackFileEdit('provisional.mjs');
  engine.trackTimeSpent('temporary',5000);
  assert.equal(engine.getMetrics().fileEditFrequency.total,1);
  const recovered={observations:{original:[{timestamp:new Date().toISOString(),recentActions:[]}]},
    patterns:[],suggestions:[],_fileEditCounts:null,_timeByArea:null};
  stored.set(learningStoreKey,JSON.stringify(recovered));
  engine.loadFromStorage();
  assert.equal(engine.storageLoadState,'READABLE');
  assert.deepEqual([...engine.observations.keys()],['original']);
  assert.deepEqual(engine.getMetrics().fileEditFrequency,{total:0,uniqueFiles:0});
  assert.deepEqual(engine.getMetrics().timeDistribution,{});
  engine.trackFileEdit('after.mjs');
  assert.deepEqual(JSON.parse(stored.get(learningStoreKey))._fileEditCounts,{'after.mjs':1});
});

test('explicit recovery to an empty store does not resurrect stale provisional learning', () => {
  stored.set(learningStoreKey,'{broken');
  const engine=new FlywheelLearningEngine();
  engine.trackFileEdit('provisional.mjs');
  engine.trackTimeSpent('temporary',5000);
  stored.delete(learningStoreKey);
  engine.loadFromStorage();
  assert.equal(engine.storageLoadState,'READABLE');
  assert.equal(engine.observations.size,0);
  assert.deepEqual(engine.getMetrics().fileEditFrequency,{total:0,uniqueFiles:0});
  assert.deepEqual(engine.getMetrics().timeDistribution,{});
  engine.trackTimeSpent('fresh',100);
  const saved=JSON.parse(stored.get(learningStoreKey));
  assert.equal(saved._fileEditCounts,null);
  assert.deepEqual(saved._timeByArea,{fresh:100});
});

test('temporary write denial after a readable load retains the last good bytes and resumes without losing in-memory actions', t => {
  const engine=new FlywheelLearningEngine();
  engine.trackFileEdit('first.mjs');
  const raw=stored.get(learningStoreKey);
  const realWrite=globals.localStorage.setItem;
  t.mock.method(globals.localStorage,'setItem',(key,value)=>{
    if(key===learningStoreKey)throw new Error('temporary quota');
    return realWrite(key,value);
  });
  engine.trackFileEdit('second.mjs');
  assert.equal(stored.get(learningStoreKey),raw);
  assert.equal(engine.getMetrics().fileEditFrequency.total,2);
  t.mock.restoreAll();
  engine.trackFileEdit('third.mjs');
  const recovered=new FlywheelLearningEngine();
  assert.equal(recovered.storageLoadState,'READABLE');
  assert.deepEqual(recovered.getMetrics().fileEditFrequency,{total:3,uniqueFiles:3});
  assert.deepEqual([...recovered.observations.values()].flat().flatMap(obs=>obs.recentActions).map(action=>action.context.filePath),
    ['first.mjs','second.mjs','third.mjs']);
});

test('a newly malformed checkpoint is never replaced by a previously readable writer', () => {
  const engine = new FlywheelLearningEngine();
  engine.trackFileEdit('first.mjs');
  stored.set(learningStoreKey, '{changed corruption');
  engine.captureCurrentState();
  assert.equal(engine.storageLoadState,'UNAVAILABLE');
  assert.equal(stored.get(learningStoreKey),'{changed corruption');
  engine.analyzePatterns();
  engine.cleanup();
  assert.equal(stored.get(learningStoreKey),'{changed corruption');
});

test('startup analysis holds if the checkpoint changes while reading the marker', t => {
  const raw=JSON.stringify({observations:{},patterns:[],suggestions:[],_fileEditCounts:{prior:1}});
  stored.set(learningStoreKey,raw);
  const normalRead=globals.localStorage.getItem;
  t.mock.method(globals.localStorage,'getItem',key=>{
    if(key==='flywheel_last_analysis')stored.set(learningStoreKey,'{interleaved');
    return normalRead(key);
  });
  const engine=new FlywheelLearningEngine();
  assert.equal(engine.storageLoadState,'UNAVAILABLE');
  assert.equal(stored.get(learningStoreKey),'{interleaved');
});
test('a stale second writer cannot overwrite a previously observed update, and explicit reload resumes',()=>{
  const first=new FlywheelLearningEngine();
  const second=new FlywheelLearningEngine();
  first.trackFileEdit('first.mjs');
  const raw=stored.get(learningStoreKey);
  second.trackFileEdit('stale.mjs');
  assert.equal(second.storageLoadState,'UNAVAILABLE');
  assert.equal(stored.get(learningStoreKey),raw);
  second.trackFileEdit('held.mjs');
  assert.equal(stored.get(learningStoreKey),raw);
  second.loadFromStorage();
  second.trackFileEdit('fresh.mjs');
  assert.deepEqual(JSON.parse(stored.get(learningStoreKey))._fileEditCounts,{'first.mjs':1,'fresh.mjs':1});
});

test('write denial retry holds if another writer changed bytes before recovery',t=>{
  const first=new FlywheelLearningEngine();
  first.trackFileEdit('before.mjs');
  const second=new FlywheelLearningEngine();
  const realWrite=globals.localStorage.setItem;
  t.mock.method(globals.localStorage,'setItem',(key,value)=>{
    if(key===learningStoreKey)throw new Error('temporary quota');
    return realWrite(key,value);
  });
  second.trackFileEdit('held.mjs');
  t.mock.restoreAll();
  first.trackFileEdit('other.mjs');
  const raw=stored.get(learningStoreKey);
  second.trackFileEdit('retry.mjs');
  assert.equal(second.storageLoadState,'UNAVAILABLE');
  assert.equal(stored.get(learningStoreKey),raw);
});

test('a pre-write read failure holds even when the write itself would succeed',t=>{
  const engine=new FlywheelLearningEngine();
  engine.trackFileEdit('before.mjs');
  const raw=stored.get(learningStoreKey);
  const read=globals.localStorage.getItem;
  t.mock.method(globals.localStorage,'getItem',key=>{
    if(key===learningStoreKey)throw new Error('read denied');
    return read(key);
  });
  engine.trackFileEdit('held.mjs');
  assert.equal(engine.storageLoadState,'UNAVAILABLE');
  assert.equal(stored.get(learningStoreKey),raw);
  t.mock.restoreAll();
  engine.trackFileEdit('still-held.mjs');
  assert.equal(stored.get(learningStoreKey),raw);
});

test('invalid public input never creates an action, counter or storage write',()=>{
  const engine=new FlywheelLearningEngine();
  engine.trackFileEdit('before.mjs');
  const raw=stored.get(learningStoreKey);
  const cyclic={};cyclic.self=cyclic;
  for(const bad of [-1,'1000',Infinity,NaN,undefined])engine.trackTimeSpent('coding',bad);
  engine.recordAction(null);
  engine.recordAction('cycle',cyclic);
  engine.recordAction('bigint',{value:1n});
  engine.trackFileEdit(null);
  engine.trackFileEdit('bad',null);
  engine.trackTimeSpent(null,1000);
  assert.equal(stored.get(learningStoreKey),raw);
  assert.equal(engine.getMetrics().fileEditFrequency.total,1);
  assert.deepEqual(engine.getMetrics().timeDistribution,{});
  assert.equal([...engine.observations.values()].flat().flatMap(obs=>obs.recentActions).length,1);
  const reopened=new FlywheelLearningEngine();
  assert.equal(reopened.storageLoadState,'READABLE');
  assert.equal(reopened.getMetrics().fileEditFrequency.total,1);
});

test('aggregate number overflow is rejected before mutation and malformed aggregate snapshots are held',()=>{
  const valid={observations:{},patterns:[],suggestions:[],_fileEditCounts:{max:Number.MAX_SAFE_INTEGER},_timeByArea:{large:Number.MAX_VALUE}};
  stored.set(learningStoreKey,JSON.stringify(valid));
  stored.set('flywheel_last_analysis',new Date().toDateString());
  const engine=new FlywheelLearningEngine();
  const raw=stored.get(learningStoreKey);
  engine.trackFileEdit('other');
  engine.trackTimeSpent('other',Number.MAX_VALUE);
  assert.equal(stored.get(learningStoreKey),raw);
  assert.equal(engine.getMetrics().fileEditFrequency.total,Number.MAX_SAFE_INTEGER);
  assert.equal(engine.getMetrics().timeDistribution.large.totalMs,Number.MAX_VALUE);
  assert.equal(engine.observations.size,0);
  for(const patch of [{_fileEditCounts:{a:Number.MAX_SAFE_INTEGER,b:1}},{_timeByArea:{a:Number.MAX_VALUE,b:Number.MAX_VALUE}}]){
    const invalid=JSON.stringify({...valid,...patch});
    stored.set(learningStoreKey,invalid);
    const next=new FlywheelLearningEngine();
    assert.equal(next.storageLoadState,'UNAVAILABLE');
    next.captureCurrentState();
    assert.equal(stored.get(learningStoreKey),invalid);
  }
});

test('serialized candidate is validated before any write, including an externally corrupted mutable row',()=>{
  const engine=new FlywheelLearningEngine();
  engine.trackFileEdit('before.mjs');
  const raw=stored.get(learningStoreKey);
  engine.suggestions.push({description:null});
  engine.captureCurrentState();
  assert.equal(engine.storageLoadState,'UNAVAILABLE');
  assert.equal(stored.get(learningStoreKey),raw);
  engine.loadFromStorage();
  engine.trackFileEdit('after.mjs');
  assert.equal(engine.getMetrics().fileEditFrequency.total,2);
});

test('unencodable mutable candidate state is held until an explicit recovery load',()=>{
  const engine=new FlywheelLearningEngine();
  engine.trackFileEdit('before.mjs');
  const raw=stored.get(learningStoreKey);
  const suggestion={description:'test'};suggestion.self=suggestion;
  engine.suggestions.push(suggestion);
  engine.captureCurrentState();
  assert.equal(engine.storageLoadState,'UNAVAILABLE');
  assert.equal(stored.get(learningStoreKey),raw);
  engine.suggestions=[];
  engine.captureCurrentState();
  assert.equal(stored.get(learningStoreKey),raw);
  engine.loadFromStorage();
  engine.trackFileEdit('after.mjs');
  assert.equal(engine.getMetrics().fileEditFrequency.total,2);
});
test('valid action context is detached from later caller edits and remains durable',()=>{
  const engine=new FlywheelLearningEngine();
  const context={detail:{tag:'original'}};
  engine.recordAction('valid',context);
  context.detail.tag='later caller edit';
  engine.captureCurrentState();
  const reloaded=new FlywheelLearningEngine();
  assert.equal([...reloaded.observations.values()].flat().flatMap(obs=>obs.recentActions)[0].context.detail.tag,'original');
});

test('malformed persisted pattern fields hold raw evidence before daily analysis and suggestion generation',()=>{
  for(const pattern of [
    {type:{toString:5},severity:'warning',description:'defective type'},
    {type:'',severity:'warning',description:'missing type'},
    {type:'legacy',severity:'warning',description:5},
    {type:'legacy',severity:[],description:'invalid severity'},
    {type:'legacy',severity:'info',description:'invalid items',items:{}},
    {type:'legacy',severity:'info',description:'invalid actions',suggestions:[5]},
  ]){
    stored.clear();
    const raw=JSON.stringify({observations:{},patterns:[pattern],suggestions:[]});
    stored.set(learningStoreKey,raw);
    const engine=new FlywheelLearningEngine();
    assert.equal(engine.storageLoadState,'UNAVAILABLE');
    assert.doesNotThrow(()=>engine.generateSuggestions());
    engine.captureCurrentState();
    assert.equal(stored.get(learningStoreKey),raw);
  }
});
test('missing, blank, malformed and duplicate persisted suggestion identity can never silently target a row',()=>{
  for(const suggestions of [
    [{description:'missing identity'}],
    [{id:' ',description:'blank identity'}],
    [{id:5,description:'malformed identity'}],
    [{id:'same',description:'first'},{id:'same',description:'duplicate'}],
  ]){
    stored.clear();
    const raw=JSON.stringify({observations:{},patterns:[],suggestions});
    stored.set(learningStoreKey,raw);
    const engine=new FlywheelLearningEngine();
    assert.equal(engine.storageLoadState,'UNAVAILABLE');
    assert.equal(engine.markSuggestionImplemented(undefined),false);
    assert.equal(engine.markSuggestionImplemented('same'),false);
    assert.equal(stored.get(learningStoreKey),raw);
  }
});
test('valid pattern and suggestion generation still permits exact ID implementation and same-day reload',()=>{
  const engine=new FlywheelLearningEngine();
  engine.trackFileEdit('hot.mjs');engine.trackFileEdit('hot.mjs');engine.trackFileEdit('hot.mjs');
  engine.analyzePatterns();
  const status=engine.getImprovementStatus();
  const id=status.topSuggestion.id;
  assert.equal(status.topSuggestion.type,'file_hotspot');
  assert.equal(status.topSuggestion.title,'Reduce Code Complexity in Hotspots');
  const raw=stored.get(learningStoreKey);
  for(const bad of [undefined,null,'',5])assert.equal(engine.markSuggestionImplemented(bad),false);
  assert.equal(stored.get(learningStoreKey),raw);
  assert.equal(engine.markSuggestionImplemented(id),true);
  assert.equal(engine.markSuggestionImplemented('unrelated'),false);
  const reloaded=new FlywheelLearningEngine();
  assert.equal(reloaded.storageLoadState,'READABLE');
  assert.equal(reloaded.getMetrics().suggestionsImplemented,1);
  assert.equal(reloaded.getImprovementStatus().topSuggestion.id,id);
});
test('legacy string pattern type inherited from Object prototype uses plain fallback title',()=>{
  const raw=JSON.stringify({observations:{},patterns:[{type:'toString',severity:'info',description:'legacy',suggestions:[]}],suggestions:[]});
  stored.set(learningStoreKey,raw);
  stored.set('flywheel_last_analysis',new Date().toDateString());
  const engine=new FlywheelLearningEngine();
  engine.generateSuggestions();
  assert.equal(engine.suggestions[0].title,'Improve Workflow Efficiency');
  engine.saveToStorage();
  assert.equal(new FlywheelLearningEngine().storageLoadState,'READABLE');
});
