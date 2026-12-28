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
import { loadModules, reloadModules, reloadModule } from "./module_loader.js";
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
