import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createEventBus } from "./core/event_bus.js";
import { createAgentRuntime } from "./agents/agent_runtime.js";
import { selfRepairAgent } from "./agents/self_repair_agent/self_repair_agent.js";
import { beginModuleDiagnosticBatch } from "./module_diagnostic_batch.js";
import { loadModules, reloadModules, reloadModule, disposeModules } from "./module_loader.js";
import { init as initEventMonitor, dispose as disposeEventMonitor } from "../modules/event-monitor/event-monitor.js";
const settle = () => new Promise(resolve => setImmediate(resolve));
test("only exact bulk provenance coalesces existing diagnostics; first and settled scans stay fresh", async () => {
  const oldFetch=globalThis.fetch,oldWindow=globalThis.window,oldWarn=console.warn,oldError=console.error;
  const requests=[],warnings=[],errors=[];
  const fixtures=mkdtempSync(join(tmpdir(),"module-diagnostic-fixture-"));
  const paths=[join(fixtures,"module.mjs"),join(fixtures,"failure.mjs"),join(fixtures,"hang.mjs")];
  writeFileSync(paths[0], 'export const moduleDefinition={id:"fixture",version:"1",description:"isolated diagnostic fixture"}; export async function init(context){if(context.emitExtra){context.emitExtra=false;context.eventBus.emit("workspace:opened",{});context.eventBus.emit("simulation:start",{});}}',{flag:"wx"});
  writeFileSync(paths[1], 'export const moduleDefinition={id:"fixture-fail",version:"1",description:"isolated failure fixture"}; export async function init(){throw Error("synthetic init refused");}',{flag:"wx"});
  writeFileSync(paths[2], 'export const moduleDefinition={id:"fixture-hang",version:"1",description:"isolated hang fixture"}; export async function init(context){context.onHang();await context.hang;}',{flag:"wx"});
  const [fixture,failure,hang]=paths.map(p=>pathToFileURL(p).href);
  let registry=[fixture,failure,...Array(14).fill(fixture)],registryFails=false;
  const context={eventBus:createEventBus(),services:{getService:()=>({registerAgent(){}})},projects:[
    {folder:"bad",name:"bad",entry:"apps/bad/entry.invalid"},
    {folder:"down",name:"down",entry:"apps/down/index.html"},
  ],emitExtra:true};
  globalThis.window={location:{href:new URL("../index.html",import.meta.url).href}};
  globalThis.fetch=async value=>{
    const url=String(value);
    if(url.endsWith("/modules/module_registry.json")){
      if(registryFails)throw Error("synthetic registry refusal");
      return {json:async()=>({modules:registry})};
    }
    requests.push(url);
    if(url==="apps/bad/app.json")return {ok:true,json:async()=>({packaging:"unsupported",entry:"entry.invalid"})};
    if(url==="apps/down/app.json")return {ok:false};
    if(url==="apps/bad/entry.invalid")return {ok:false};
    if(url==="apps/down/index.html")throw Error("synthetic unreachable");
    throw Error("unexpected fetch: "+url);
  };
  console.warn=(...args)=>warnings.push(args);console.error=(...args)=>errors.push(args);
  const actualEvents=[],wildcard=[];
  try {
    const runtime=createAgentRuntime(context);
    runtime.startAgent(selfRepairAgent);
    runtime.startAgent({id:"other",subscribeEvents:["module:loaded"],handleEvent(payload,ctx,name){actualEvents.push([payload.id,ctx===context,name]);}});
    context.eventBus.on("*",envelope=>{if(envelope.name==="module:loaded")wildcard.push(envelope);});
    await loadModules(context);await settle();
    assert.equal(actualEvents.length,15);
    assert.equal(actualEvents.every(x=>x[0]==="fixture"&&x[1]&&x[2]==="module:loaded"),true);
    assert.equal(wildcard.length,15);
    assert.equal(wildcard.every(x=>Object.keys(x).sort().join(",")==="data,name,timestamp"),true);
    // Two independent workspace/sim events + first and final bulk scans.
    assert.equal(requests.length,16);
    for(const w of ["SelfRepair: invalid entry configuration","SelfRepair: broken app entry","SelfRepair: failed to load app"])
      assert.equal(warnings.filter(x=>x[0]===w).length,4);
    assert.equal(errors.length,1);
    await reloadModule("fixture",context);await settle();assert.equal(requests.length,20);
    registry=[];await reloadModules(context);await settle();assert.equal(requests.length,20);
    registryFails=true;await assert.rejects(()=>loadModules(context),/synthetic registry refusal/);
    registryFails=false;registry=[fixture];await loadModules(context);await settle();assert.equal(requests.length,24);

    // A later hung init cannot suppress first evidence. A separate individual
    // reload during this same context bulk is immediate, not misattributed.
    let release,onHang;
    context.hang=new Promise(resolve=>{release=resolve;});
    const hung=new Promise(resolve=>{onHang=resolve;});context.onHang=onHang;
    registry=[fixture,hang,fixture];
    const inProgress=loadModules(context);
    await hung;await settle();assert.equal(requests.length,28);
    await reloadModule("fixture",context);await settle();assert.equal(requests.length,32);
    release();await inProgress;await settle();assert.equal(requests.length,36);

    const outer=beginModuleDiagnosticBatch(context),inner=beginModuleDiagnosticBatch(context);
    const alreadyConsumed=outer.nextMetadata();
    context.eventBus.emit("module:loaded",{},alreadyConsumed);
    context.eventBus.emit("module:loaded",{},inner.nextMetadata());
    context.eventBus.emit("module:loaded",{},outer.nextMetadata());
    context.eventBus.emit("module:loaded",{},inner.nextMetadata());
    await settle();assert.equal(requests.length,44);
    inner.settle();await settle();assert.equal(requests.length,48);
    outer.settle();outer.settle();await settle();assert.equal(requests.length,52);
    // Missing or foreign-context provenance stays independent and immediate.
    const foreign=beginModuleDiagnosticBatch({});
    context.eventBus.emit("module:loaded",{});
    context.eventBus.emit("module:loaded",{},foreign.nextMetadata());
    context.eventBus.emit("module:loaded",{},alreadyConsumed);
    await settle();assert.equal(requests.length,64);
    foreign.settle();await settle();assert.equal(requests.length,64);
    context.eventBus.emit("workspace:opened",{});context.eventBus.emit("simulation:start",{});await settle();assert.equal(requests.length,72);
  } finally {
    globalThis.fetch=oldFetch;globalThis.window=oldWindow;console.warn=oldWarn;console.error=oldError;
    for(const p of paths)unlinkSync(p);rmdirSync(fixtures);
  }
});

test("actual Event Monitor preserves bulk provenance through the existing module loader", async () => {
  const oldFetch=globalThis.fetch,oldWindow=globalThis.window,oldDocument=globalThis.document;
  const fixtureDir=mkdtempSync(join(tmpdir(),"event-monitor-diagnostics-"));
  const fixturePath=join(fixtureDir,"module.mjs");
  writeFileSync(fixturePath,'export const moduleDefinition={id:"monitor-fixture",version:"1",description:"diagnostic fixture"}; export function init() {}',{flag:"wx"});
  const fixture=pathToFileURL(fixturePath).href;
  const monitor=new URL("../modules/event-monitor/event-monitor.js",import.meta.url).href;
  const registry=[...Array(5).fill(fixture),monitor,...Array(9).fill(fixture)];
  const nodes=new Map(),logged=[],requests=[],named=[],wildcard=[];
  const panel={style:{},appendChild(node){nodes.set(node.id,node);}};
  const ui={createPanel(id){nodes.set(id,panel);return panel;},removePanel(id){nodes.delete(id);}};
  const eventBus=createEventBus(),originalEmit=eventBus.emit;
  const projects=Array.from({length:25},(_,index)=>({folder:"app-"+index,name:"App "+index,entry:"apps/app-"+index+"/index.html"}));
  const context={eventBus,projects,services:{getService(name){return name==="ui"?ui:{registerAgent(){}};}}};
  globalThis.window={location:{href:new URL("../index.html",import.meta.url).href},isDeveloperModeEnabled:()=>false,addEventListener(){},removeEventListener(){}};
  globalThis.document={getElementById:id=>nodes.get(id)||null,createElement:()=>({prepend(entry){logged.push(entry.textContent);}})};
  globalThis.fetch=async input=>{
    const url=String(input);
    if(url.endsWith("/modules/module_registry.json"))return {json:async()=>({modules:registry})};
    requests.push(url);
    return {ok:true,json:async()=>({packaging:"classic-static",entry:"index.html"})};
  };
  eventBus.on("module:loaded",(payload,metadata)=>named.push({id:payload.id,metadata}));
  eventBus.on("*",envelope=>{if(envelope.name==="module:loaded")wildcard.push(envelope);});
  try {
    createAgentRuntime(context).startAgent(selfRepairAgent);
    await loadModules(context);await settle();
    assert.equal(requests.length,100,"exact 25-app bulk: first and final scans only");
    assert.equal(named.length,15);
    assert.equal(named[5].id,"event-monitor");
    assert.equal(named.every(x=>x.metadata && typeof x.metadata==="object"),true);
    assert.equal(new Set(named.map(x=>x.metadata)).size,15);
    assert.equal(wildcard.length,15);
    assert.equal(wildcard.every(x=>Object.keys(x).sort().join(",")==="data,name,timestamp"),true);
    assert.deepEqual(logged,Array(10).fill("module:loaded"));
    // Distinct normal events and individual reload remain immediate.
    eventBus.emit("workspace:opened",{});eventBus.emit("simulation:start",{});await settle();
    assert.equal(requests.length,200);
    await reloadModule("monitor-fixture",context);await settle();
    assert.equal(requests.length,250);
  } finally {
    await disposeModules(context);
    assert.equal(eventBus.emit,originalEmit);
    globalThis.fetch=oldFetch;globalThis.window=oldWindow;globalThis.document=oldDocument;
    unlinkSync(fixturePath);rmdirSync(fixtureDir);
  }
});

test("Event Monitor transparently preserves receiver, all arguments, return and thrown errors", async () => {
  const oldWindow=globalThis.window,oldDocument=globalThis.document;
  const nodes=new Map(),logged=[],calls=[],result={},failure=Error("original emit failure"),metadata={};
  const panel={style:{},appendChild(node){nodes.set(node.id,node);}};
  const ui={createPanel(id){nodes.set(id,panel);return panel;},removePanel(id){nodes.delete(id);}};
  const context={eventBus:{emit(...args){calls.push({receiver:this,args});if(args[0]==="refuse")throw failure;return result;}},services:{getService:()=>ui}};
  const original=context.eventBus.emit,receiver={};
  globalThis.window={isDeveloperModeEnabled:()=>false,addEventListener(){},removeEventListener(){}};
  globalThis.document={getElementById:id=>nodes.get(id)||null,createElement:()=>({prepend(entry){logged.push(entry.textContent);}})};
  try {
    initEventMonitor(context);
    assert.equal(context.eventBus.emit.call(receiver,"ok",undefined,metadata,"fourth"),result);
    assert.equal(calls[0].receiver,receiver);
    assert.deepEqual(calls[0].args,["ok",undefined,metadata,"fourth"]);
    assert.equal(calls[0].args[2],metadata);
    assert.throws(()=>context.eventBus.emit("refuse"),error=>error===failure);
    assert.deepEqual(calls[1].args,["refuse"]);
    assert.deepEqual(logged,["ok","refuse"]);
  } finally {
    disposeEventMonitor(context);
    assert.equal(context.eventBus.emit,original);
    globalThis.window=oldWindow;globalThis.document=oldDocument;
  }
});
