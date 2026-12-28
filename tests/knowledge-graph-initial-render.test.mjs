import test from 'node:test';
import assert from 'node:assert/strict';
import * as actual from '../modules/knowledge-graph/knowledge-graph.js';
function fixture({ failedModules = null, failedListing = null, failRender = false } = {}) {
  let clears = 0, elements = 0;
  const panels = new Map(), services = new Map(), listeners = new Map(), winListeners = new Map();
  const registerEvents = [];
  class Element {
    constructor(tag) { this.tag = tag; this.children = []; this.style = {}; this.textContent = ''; }
    set innerHTML(value) { assert.equal(value, ''); this.children = []; if (this.tag === 'panel') { clears += 1; if (failRender) throw new Error('display failure'); } }
    appendChild(element) { this.children.push(element); return element; }
  }
  const ui = { createPanel(id) { const panel = new Element('panel'); panels.set(id, panel); return panel; }, removePanel: id => panels.delete(id) };
  services.set('ui', ui); services.set('one', {}); services.set('two', {});
  const context = {
    services: { getService: key => services.get(key), listServices: () => { if (failedListing) throw failedListing; return [...services.keys()]; },
      registerService(key, value) { registerEvents.push(key); services.set(key, value); return value; }, unregisterService: key => services.delete(key) },
    projects: Array.from({ length: 23 }, (_, index) => ({ id: `project-${22-index}` })),
    moduleLoader: { getLoadedModules() { if (failedModules) throw failedModules; return [{ moduleDefinition: { id: 'z-module' } }, { moduleDefinition: { id: 'a-module' } }]; } },
    eventBus: { on(kind, handler) { listeners.set(kind, handler); return () => listeners.delete(kind); } },
  };
  const document = { getElementById: id => panels.get(id), createElement: tag => { elements += 1; return new Element(tag); } };
  const window = { isDeveloperModeEnabled: () => false, addEventListener: (kind, handler) => winListeners.set(kind, handler), removeEventListener: kind => winListeners.delete(kind) };
  const snap = node => ({ tag: node.tag, text: node.textContent, children: node.children.map(snap), style: node.style });
  const panel = () => panels.get('knowledge-graph-panel');
  const graph = () => services.get('knowledgeGraph');
  const run = async (fn, module = actual) => {
    const oldDoc = globalThis.document, oldWin = globalThis.window;
    globalThis.document = document; globalThis.window = window;
    try { return await fn(module); } finally { module.dispose(context); globalThis.document = oldDoc; globalThis.window = oldWin; }
  };
  return { run, context, panel, graph, listeners, winListeners, registerEvents, snapshot: () => snap(panel()), counters: () => ({ clears, elements }) };
}

test('23 projects, modules and registered services are fully populated and final panel rendered once', async () => {
  const h = fixture();
  await h.run(mod => {
    mod.init(h.context);
    assert.equal(h.counters().clears, 1);
    assert.equal(h.panel().style.display, 'none');
    const graph = h.graph();
    assert.equal(graph.getNodes().length, 30);
    assert.equal(graph.getEdges().length, 29);
    assert.deepEqual(h.registerEvents, ['knowledgeGraph']);
    assert.equal(h.listeners.size, 1); assert.equal(h.winListeners.size, 1);
    const sections = h.snapshot().children;
    assert.deepEqual(sections.map(x=>x.children[0].text), ['Modules','Services','Projects']);
    assert.deepEqual(sections[0].children[1].children.map(x=>x.text), ['a-module','z-module']);
    assert.equal(sections[2].children[1].children.length,23);
    assert.deepEqual(sections[2].children[1].children.map(x=>x.text), [...h.context.projects.map(x=>x.id)].sort((a,b)=>a.localeCompare(b)));
    const duplicates = h.counters().clears;
    assert.equal(graph.addNode('project','project-1').id,'project-1');
    assert.equal(graph.addEdge('project:project-1','system:stephanos-os','connected-to'),null);
    assert.equal(h.counters().clears,duplicates);
    const node = graph.addNode('project','later');
    assert.equal(node.id,'later'); assert.equal(h.counters().clears,duplicates+1);
    h.listeners.get('module:loaded')({ id: 'later-module' });
    assert.equal(h.counters().clears,duplicates+3);
    const instance = {}; assert.equal(h.context.services.registerService('later-service',instance),instance);
    assert.equal(h.counters().clears,duplicates+5);
  });
  assert.equal(h.listeners.size,0); assert.equal(h.winListeners.size,0);
});

test('original initialization error is rethrown, partial graph renders and later additions render immediately', async () => {
  const failure = new Error('module enumeration failed');
  const h = fixture({ failedModules: failure });
  await h.run(mod => {
    assert.throws(()=>mod.init(h.context), error=>error===failure);
    assert.equal(h.counters().clears,1);
    assert.equal(h.graph().getNodes().length,24);
    assert.equal(h.graph().getEdges().length,23);
    h.graph().addNode('project','after failure');
    assert.equal(h.counters().clears,2);
  });
});

test('final display error propagates; no successful init is reported', async () => {
  const h = fixture({ failRender: true });
  await h.run(mod => {
    const originalRegister = h.context.services.registerService;
    assert.throws(()=>mod.init(h.context), /display failure/);
    assert.equal(h.counters().clears,1);
    // The loader does not dispose a failed init before other modules load.
    // Check the live context BEFORE the fixture's final cleanup.
    assert.equal(h.context.services.registerService, originalRegister);
    assert.equal(h.listeners.size,0);
    assert.equal(h.winListeners.size,0);
    const later = {};
    assert.equal(h.context.services.registerService('later-unrelated',later),later);
    assert.equal(h.counters().clears,1);
    assert.throws(()=>h.graph().addNode('project','after display failure'),/display failure/);
  });
});
test('compound data listing and partial display failure restores newly installed hooks before rethrowing the original error', async () => {
  const failure = new Error('listing failed after wrapper installed');
  const h = fixture({ failedListing: failure, failRender: true });
  const reports = [], originalErrorLog = console.error;
  console.error = (...args) => reports.push(args);
  try {
    await h.run(mod => {
      const originalRegister = h.context.services.registerService;
      assert.throws(()=>mod.init(h.context), error=>error===failure);
      assert.equal(h.context.services.registerService,originalRegister);
      assert.equal(h.listeners.size,0);
      assert.equal(h.winListeners.size,0);
      const later = {};
      assert.equal(h.context.services.registerService('later-unrelated',later),later);
      assert.equal(h.counters().clears,1);
      assert.equal(reports.length,1);
      assert.match(reports[0][0], /partial display failed/);
      assert.equal(reports[0][1].message, 'display failure');
    });
  } finally { console.error = originalErrorLog; }
});