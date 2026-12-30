import test from 'node:test';import assert from 'node:assert/strict';import {enterHolodeckBaseline,createHolodeckEntryLifecycle} from '../holodeck-baseline-v0.mjs';import {HOLODECK_ROOM} from '../holodeck-layout-v1.mjs';
async function setup(localFloor,spatialDecks){const opts=[],calls=[],session=new EventTarget();session.visibilityState='visible';session.inputSources=[];session.updateRenderState=x=>{session.renderState=x;};session.requestReferenceSpace=async type=>{calls.push(type);if(type==='local-floor'&&!localFloor)throw Error('fixture local-floor unavailable');return {type};};session.requestAnimationFrame=fn=>{session.draw=fn;};session.end=async()=>session.dispatchEvent(new Event('end'));const canvas={getContext:()=>({})},navigatorRef={xr:{requestSession:async()=>session}};function rendererFactory(o){opts.push(o);return {geometry:{room:HOLODECK_ROOM,obstacles:[],ideaCube:{}},dispose(){},drawFrame(){return {poseAvailable:true,viewCount:2};}};}const result=await enterHolodeckBaseline({navigatorRef,canvas,xrWebGLLayerCtor:class{},rendererFactory,gateRoomPreview:true,spatialDecks});assert.ok(result.ok,result.reason);await session.end();return {opts:opts[0],result,calls};}
test('normal immersive adapter admits unified stairs only on local-floor, ordinary and fallback lower paths preserved',async()=>{const upper=await setup(true,true);assert.equal(upper.opts.manufacturingUnifiedSourcePreview,true);assert.equal(upper.opts.allowUnifiedXr,true);assert.deepEqual(upper.calls,['local-floor']);const fallback=await setup(false,true);assert.equal(fallback.opts.manufacturingUnifiedSourcePreview,undefined);assert.deepEqual(fallback.calls,['local-floor','local']);assert.match(fallback.result.reason,/lower rooms only/);const normal=await setup(true,false);assert.equal(normal.opts.manufacturingUnifiedSourcePreview,undefined);});
test('unified normal XR callback stops before any locomotion when context is lost, restoration never resumes it',async()=>{
 const run=await lossFixture(true);
 run.session.draw(1,run.frame);assert.equal(run.poseReads,1);assert.equal(run.draws,1);
 const retained=run.session.draw;
 run.gl.lost=true;retained(10,run.frame);
 assert.equal(run.poseReads,1);assert.equal(run.draws,1);assert.equal(run.endCalls,1);
 run.gl.lost=false;run.canvas.dispatchEvent(new Event('webglcontextrestored'));retained(20,run.frame);
 assert.equal(run.poseReads,1);assert.equal(run.draws,1);
 const fresh=await lossFixture(true);assert.ok(fresh.result.ok);assert.notEqual(fresh.session,run.session);await fresh.session.end();
});
test('unified actual native context-loss and reference reset listeners close ownership before next queued callback',async()=>{
 for(const event of ['webglcontextlost','reset']){
  const run=await lossFixture(true);const retained=run.session.draw;
  (event==='reset'?run.space:run.canvas).dispatchEvent(new Event(event));
  retained(10,run.frame);assert.equal(run.poseReads,0);assert.equal(run.draws,0);assert.equal(run.endCalls,1);
  run.canvas.dispatchEvent(new Event('webglcontextrestored'));run.space.dispatchEvent(new Event('reset'));retained(20,run.frame);assert.equal(run.poseReads,0);assert.equal(run.endCalls,1);
 }
 const ordinary=await lossFixture(false);
 ordinary.space.dispatchEvent(new Event('reset'));ordinary.canvas.dispatchEvent(new Event('webglcontextlost'));assert.equal(ordinary.endCalls,0);await ordinary.session.end();
});
async function lossFixture(spatialDecks){
 let poseReads=0,draws=0,endCalls=0;
 const session=new EventTarget(),space=new EventTarget(),canvas=new EventTarget(),gl={lost:false,isContextLost(){return this.lost;}};
 canvas.getContext=()=>gl;session.visibilityState='visible';session.inputSources=[];session.updateRenderState=x=>{session.renderState=x;};session.requestReferenceSpace=async()=>space;session.requestAnimationFrame=fn=>{session.draw=fn;};session.end=async()=>{endCalls++;session.dispatchEvent(new Event('end'));};
 const result=await enterHolodeckBaseline({navigatorRef:{xr:{requestSession:async()=>session}},canvas,xrWebGLLayerCtor:class{},rendererFactory(){return {geometry:{room:HOLODECK_ROOM,obstacles:[],ideaCube:{}},dispose(){},drawFrame(){draws++;return {poseAvailable:true,viewCount:2};}};},gateRoomPreview:true,spatialDecks});
 assert.ok(result.ok,result.reason);
 return {session,space,canvas,gl,result,frame:{session,getViewerPose(){poseReads++;return null;}},get poseReads(){return poseReads;},get draws(){return draws;},get endCalls(){return endCalls;}};
}
test('managed unified context/reset close rejection retains owner until actual native end and never re-arms hidden movement',async()=>{
 for(const kind of ['reset','webglcontextlost']){
  let endCalls=0,requests=0,poseReads=0,progress=[];
  const session=new EventTarget(),space=new EventTarget(),canvas=new EventTarget(),gl={isContextLost:()=>false};
  canvas.getContext=()=>gl;session.visibilityState='visible';session.inputSources=[];session.requestReferenceSpace=async()=>space;session.updateRenderState=()=>{};session.requestAnimationFrame=fn=>{session.draw=fn;};session.end=async()=>{endCalls++;throw Error('fixture close rejected');};
  const entry=createHolodeckEntryLifecycle(),result=await entry.enter({navigatorRef:{xr:{requestSession:async()=>{requests++;return session;}}},canvas,xrWebGLLayerCtor:class{},rendererFactory(){return {geometry:{room:HOLODECK_ROOM,obstacles:[],ideaCube:{}},dispose(){},drawFrame(){return {poseAvailable:true,viewCount:2};}};},gateRoomPreview:true,spatialDecks:true,onEntryProgress:p=>progress.push(p)});
  assert.ok(result.ok);const old=session.draw;
  (kind==='reset'?space:canvas).dispatchEvent(new Event(kind));await new Promise(r=>setImmediate(r));
  old(10,{session,getViewerPose(){poseReads++;return null;}});assert.equal(poseReads,0);assert.equal(endCalls,1);assert.equal(entry.isBusy(),true);assert.match(progress.at(-1).detail,/close was rejected/);assert.match(progress.at(-1).detail,kind==='reset'?/tracking origin reset/:/graphics context lost/);
  assert.equal((await entry.enter()).busy,true);assert.equal(requests,1);
  canvas.dispatchEvent(new Event('webglcontextrestored'));old(20,{session,getViewerPose(){poseReads++;return null;}});assert.equal(poseReads,0);assert.equal(endCalls,1);
  session.dispatchEvent(new Event('end'));assert.equal(entry.isBusy(),false);assert.match(progress.at(-1).detail,/XR session closed/);
 }
});
