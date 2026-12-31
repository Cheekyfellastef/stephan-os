import assert from 'node:assert/strict';
import { after, beforeEach, test } from 'node:test';

// A deliberately limited DOM fixture: memory rendering must use text nodes,
// never an HTML parser. Browser layout and WebGL proof are separate gates.
class Element {
  constructor(tag, ownerDocument) {
    this.tagName = tag.toUpperCase();
    this.ownerDocument = ownerDocument;
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.style = {};
    this.className = '';
    this.id = '';
    this._text = '';
    this.htmlWrites = 0;
  }
  set textContent(value) { this._text = String(value); this.children = []; }
  get textContent() { return this._text + this.children.map(child => child.textContent).join(''); }
  get innerHTML() { return this._text; }
  set innerHTML(value) {
    this.htmlWrites++;
    assert.equal(this.ownerDocument.rejectHTML, false, 'saved memory must never be interpreted as HTML');
    this._text = String(value);
    this.children = [];
  }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  append(...nodes) { for (const node of nodes) { node.parentNode = this; this.children.push(node); } }
  appendChild(node) { this.append(node); return node; }
  replaceChildren(...nodes) { this._text = ''; this.children = []; this.append(...nodes); }
  insertAdjacentElement(position, node) {
    if (position === 'afterbegin') {
      node.parentNode = this;
      this.children.unshift(node);
      return;
    }
    const siblings = this.parentNode.children;
    const index = siblings.indexOf(this) + (position === 'afterend' ? 1 : 0);
    node.parentNode = this.parentNode;
    siblings.splice(index, 0, node);
  }
  querySelector(selector) {
    for (const child of this.children) {
      if (selector.startsWith('.') && child.className.split(' ').includes(selector.slice(1))) return child;
      if (selector.startsWith('#') && child.id === selector.slice(1)) return child;
      const nested = child.querySelector(selector);
      if (nested) return nested;
    }
    return null;
  }
}

function makeDocument({ rejectHTML = true } = {}) {
  const listeners = new Map();
  const doc = {
    rejectHTML,
    readyState: 'loading',
    createElement: tag => new Element(tag, doc),
    querySelector: selector => doc.body.querySelector(selector) || doc.head.querySelector(selector),
    getElementById: id => doc.querySelector(`#${id}`),
    addEventListener: (name, callback) => {
      if (!listeners.has(name)) listeners.set(name, []);
      listeners.get(name).push(callback);
    },
    dispatchReady: () => {
      doc.readyState = 'complete';
      for (const callback of listeners.get('DOMContentLoaded') || []) callback();
    }
  };
  doc.body = doc.createElement('body');
  doc.head = doc.createElement('head');
  return doc;
}

const originalGlobals = new Map(['document', 'localStorage', 'setInterval'].map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
const storage = new Map([['flywheel_last_analysis', new Date().toDateString()]]);
const intervals = [];
globalThis.localStorage = {
  getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, String(value))
};
globalThis.setInterval = (callback, milliseconds) => {
  const timer = { callback, milliseconds };
  intervals.push(timer);
  return timer;
};
delete globalThis.document;
const memory = await import('./conversationMemory.mjs');
const display = await import('./memoryInsightsDisplay.mjs');
const { flywheelLearningEngine, FlywheelLearningEngine } = await import('./flywheelLearningEngine.mjs');
const getImprovementStatus = flywheelLearningEngine.getImprovementStatus;
flywheelLearningEngine.getImprovementStatus = () => ({ patternsDetected: 0, suggestionsAvailable: 0, metrics: {} });

after(() => {
  flywheelLearningEngine.getImprovementStatus = getImprovementStatus;
  for (const [name, descriptor] of originalGlobals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else delete globalThis[name];
  }
});
beforeEach(() => {
  memory.conversationMemory.store.clear();
  memory.conversationMemory.topicsIndex.clear();
  storage.delete('stephanos_conversation_memory');
  globalThis.document = makeDocument();
});

test('populated saved memory renders literal topic and message content', () => {
  const topic = '\"><img src=x onerror="globalThis.memoryInjected=true">';
  const content = '<svg onload="globalThis.memoryInjected=true">';
  storage.set('stephanos_conversation_memory', JSON.stringify({ sessions: {
    saved: { id: 'saved', updatedAt: '2026-12-02T09:00:00Z', topics: [topic], messages: [{ content }] }
  } }));
  memory.conversationMemory.loadFromStorage();
  const container = document.createElement('div');
  display.updateMemoryInsights(container);
  assert.equal(container.querySelector('.memory-title').textContent, 'Recent Insights (1)');
  assert.equal(container.querySelector('.memory-item').dataset.topic, topic);
  assert.equal(container.querySelector('.memory-topic').textContent, `#${topic}`);
  assert.equal(container.querySelector('.memory-snippet').textContent, `${content}...`);
  assert.equal(container.querySelector('.memory-count').textContent, '1 msgs');
  assert.deepEqual(container.querySelector('.memory-item').children.map(node => node.tagName), ['SPAN', 'SPAN', 'SPAN']);
});

test('empty memory replaces earlier insights without evaluating HTML', () => {
  memory.conversationMemory.store.set('saved', { topics: ['work'], messages: [{ content: 'A saved fact' }] });
  const container = document.createElement('div');
  display.updateMemoryInsights(container);
  memory.conversationMemory.store.clear();
  display.updateMemoryInsights(container);
  assert.equal(container.querySelector('.memory-item'), null);
  assert.match(container.querySelector('.memory-empty').textContent, /after conversations/);
});

test('non-string persisted topic and content use safe display fallbacks', () => {
  memory.conversationMemory.store.set('malformed', { topics: [{}], messages: [{ content: { text: 'unexpected shape' } }] });
  assert.deepEqual(display.getRecentMemoryInsights(), [{ topic: 'general', messageCount: 1, snippet: 'No content...' }]);
  memory.conversationMemory.store.set('malformed', { topics: null, messages: {} });
  assert.deepEqual(display.getRecentMemoryInsights(), [{ topic: 'general', messageCount: 0, snippet: 'No content...' }]);
});

test('memory auto-initialization and repeated launcher renders share one timer', async () => {
  const before = intervals.filter(timer => timer.milliseconds === 60000).length;
  const module = await import('./memoryInsightsDisplay.mjs?memory-lifecycle');
  module.startMemoryUpdates();
  document.dispatchReady();
  const timer = module.startMemoryUpdates();
  assert.equal(intervals.filter(item => item.milliseconds === 60000).length - before, 1);
  assert.equal(module.startMemoryUpdates(), timer);
  document.body.replaceChildren();
  module.startMemoryUpdates();
  memory.conversationMemory.store.set('fresh', { topics: ['work'], messages: [{ content: 'New insight' }] });
  timer.callback();
  assert.match(document.querySelector('.memory-snippet').textContent, /New insight/);
});

test('learning auto-initialization and repeated launcher renders share one timer', async () => {
  globalThis.document = makeDocument({ rejectHTML: false });
  const before = intervals.filter(timer => timer.milliseconds === 30000).length;
  const module = await import('./learningStatusIndicator.mjs?learning-lifecycle');
  module.startLearningStatusUpdates();
  document.dispatchReady();
  const timer = module.startLearningStatusUpdates();
  assert.equal(intervals.filter(item => item.milliseconds === 30000).length - before, 1);
  assert.equal(module.startLearningStatusUpdates(), timer);
  document.body.replaceChildren();
  module.startLearningStatusUpdates();
  assert.ok(document.querySelector('.launcher-learning-status'));
  timer.callback();
});

test('learning banner leaves unchanged status alone and repairs changed or remounted display', async () => {
  globalThis.document = makeDocument({ rejectHTML: false });
  const module = await import('./learningStatusIndicator.mjs?learning-display-dedup');
  const original = flywheelLearningEngine.getImprovementStatus;
  let status = { patternsDetected: 0, suggestionsAvailable: 0, metrics: {} };
  flywheelLearningEngine.getImprovementStatus = () => status;
  try {
    const banner = document.createElement('div');
    module.updateLearningStatus(banner);
    assert.match(banner.innerHTML, /Learning in progress/);
    for (let i = 0; i < 120; i++) module.updateLearningStatus(banner);
    assert.equal(banner.htmlWrites, 1, 'one hour of unchanged sampled banner content');
    status = { patternsDetected: 3, suggestionsAvailable: 2, highPrioritySuggestions: 1, metrics: { suggestionsImplemented: 1 } };
    module.updateLearningStatus(banner);
    assert.equal(banner.htmlWrites, 2);
    assert.match(banner.innerHTML, /3 patterns detected/);
    assert.match(banner.innerHTML, /2 improvements available/);
    assert.match(banner.innerHTML, /1 implemented/);
    module.updateLearningStatus(banner);
    assert.equal(banner.htmlWrites, 2);
    banner.innerHTML = 'external replacement';
    module.updateLearningStatus(banner);
    assert.equal(banner.htmlWrites, 4);
    assert.match(banner.innerHTML, /3 patterns detected/);
    const remounted = document.createElement('div');
    module.updateLearningStatus(remounted);
    assert.equal(remounted.htmlWrites, 1);
    assert.equal(remounted.innerHTML, banner.innerHTML);
    status = { patternsDetected: 0, suggestionsAvailable: 0, metrics: {} };
    module.updateLearningStatus(remounted);
    assert.equal(remounted.htmlWrites, 2);
    assert.match(remounted.innerHTML, /Learning in progress/);
  } finally {
    flywheelLearningEngine.getImprovementStatus = original;
  }
});

test('local metric storage load outcome distinguishes readable empty from unavailable or malformed',()=>{
  const memoryKey='stephanos_conversation_memory', learningKey='stephanos_flywheel_observations';
  const priorGet=globalThis.localStorage.getItem;
  try {
    storage.delete(memoryKey);storage.delete(learningKey);
    const emptyMemory=new memory.ConversationMemory(),emptyLearning=new FlywheelLearningEngine();
    assert.equal(emptyMemory.storageLoadState,'READABLE');assert.equal(emptyMemory.store.size,0);
    assert.equal(emptyLearning.storageLoadState,'READABLE');assert.equal(emptyLearning.patterns.length,0);
    storage.set(memoryKey,JSON.stringify({sessions:{}}));
    storage.set(learningKey,JSON.stringify({observations:{},patterns:[],suggestions:[]}));
    assert.equal(new memory.ConversationMemory().storageLoadState,'READABLE');
    assert.equal(new FlywheelLearningEngine().storageLoadState,'READABLE');
    storage.set(memoryKey,'not JSON');storage.set(learningKey,'not JSON');
    assert.equal(new memory.ConversationMemory().storageLoadState,'UNAVAILABLE');
    assert.equal(new FlywheelLearningEngine().storageLoadState,'UNAVAILABLE');
    storage.set(memoryKey,'{}');storage.set(learningKey,'{}');
    assert.equal(new memory.ConversationMemory().storageLoadState,'UNAVAILABLE');
    assert.equal(new FlywheelLearningEngine().storageLoadState,'UNAVAILABLE');
    globalThis.localStorage.getItem=()=>{throw Error('fixture storage unavailable');};
    assert.equal(new memory.ConversationMemory().storageLoadState,'UNAVAILABLE');
    assert.equal(new FlywheelLearningEngine().storageLoadState,'UNAVAILABLE');
  } finally {
    globalThis.localStorage.getItem=priorGet;storage.delete(memoryKey);storage.delete(learningKey);
  }
});

test('actual Intelligence update samples local availability and cached counts without extra storage access',async()=>{
  const module=await import('./unifiedIntelligenceDashboard.mjs?local-scope-integration');
  const priorDocument=globalThis.document;
  const doc=makeDocument({rejectHTML:false});globalThis.document=doc;
  const tile=doc.createElement('div');tile.isConnected=true;
  const engine=flywheelLearningEngine,store=memory.conversationMemory;
  const originalEngineState=engine.storageLoadState,originalMemoryState=store.storageLoadState;
  const originalStatus=engine.getImprovementStatus,originalSessions=store.store,originalTopics=store.topicsIndex;
  const oldGet=globalThis.localStorage.getItem,oldSet=globalThis.localStorage.setItem;
  const priorTimerCount=intervals.length;
  let storageReads=0,storageWrites=0,metricReads=0,patterns=0;
  try {
    engine.storageLoadState='UNAVAILABLE';store.storageLoadState='UNAVAILABLE';
    engine.getImprovementStatus=()=>{metricReads++;return {patternsDetected:patterns,suggestionsAvailable:0,metrics:{suggestionsImplemented:0}};};
    store.store=new Map([['unproven-fixture',{}]]);store.topicsIndex=new Map();
    globalThis.localStorage.getItem=()=>{storageReads++;throw Error('unexpected storage read');};
    globalThis.localStorage.setItem=()=>{storageWrites++;throw Error('unexpected storage write');};
    assert.equal(module.startUnifiedIntelligenceUpdates(tile),tile);
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(intervals.length,priorTimerCount+1);
    const timer=intervals.at(-1);assert.equal(timer.milliseconds,15000);
    assert.match(tile.innerHTML,/Browser learning patterns<\/span><strong>Not available/);
    assert.match(tile.innerHTML,/Browser remembered sessions<\/span><strong>Not available/);
    assert.equal(metricReads,0);
    engine.storageLoadState='READABLE';store.storageLoadState='READABLE';store.store.clear();
    await timer.callback();
    assert.match(tile.innerHTML,/Browser learning patterns<\/span><strong>0/);
    assert.match(tile.innerHTML,/Browser remembered sessions<\/span><strong>0/);
    patterns=3;store.store.set('cached-fixture-one',{});store.store.set('cached-fixture-two',{});
    await timer.callback();
    assert.match(tile.innerHTML,/Browser learning patterns<\/span><strong>3/);
    assert.match(tile.innerHTML,/Browser remembered sessions<\/span><strong>2/);
    assert.match(tile.innerHTML,/Project knowledge sharing<\/span><strong>Awaiting data/);
    const writes=tile.htmlWrites;await timer.callback();assert.equal(tile.htmlWrites,writes);
    assert.equal(metricReads,3);assert.equal(storageReads,0);assert.equal(storageWrites,0);
  } finally {
    tile.isConnected=false;intervals.splice(priorTimerCount);
    engine.storageLoadState=originalEngineState;store.storageLoadState=originalMemoryState;
    engine.getImprovementStatus=originalStatus;store.store=originalSessions;store.topicsIndex=originalTopics;
    globalThis.localStorage.getItem=oldGet;globalThis.localStorage.setItem=oldSet;
    globalThis.document=priorDocument;
  }
});
