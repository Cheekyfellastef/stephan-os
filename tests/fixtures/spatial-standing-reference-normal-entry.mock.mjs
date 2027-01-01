import test from 'node:test';
// Existing normal-entry source and exact tracked mock-GL contract; no browser or live placement.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createHolodeckRoomRenderer} from '../../apps/spatial-bridge/holodeck-room-v1.mjs';
import {enterHolodeckBaseline} from '../../apps/spatial-bridge/holodeck-baseline-v0.mjs';
import {ONEILL_CYLINDER_VIEWPORTS} from '../../apps/spatial-bridge/holodeck-layout-v1.mjs';
import {createHolodeckCubeScene} from '../../apps/spatial-bridge/holodeck-cube-scene-v1.mjs';
import {createHolodeckCubeStore} from '../../apps/spatial-bridge/holodeck-cube-store-v1.mjs';
import {createStandingReferenceRendererBatchDraftV1} from '../../shared/agents/spatialStandingReferenceRendererBatchDraftV1.mjs';
function createTrackedGl() {
  const calls=[],resources={buffers:[],textures:[]};
  const gl={drawingBufferWidth:800,drawingBufferHeight:400};
  for (const key of ['VERTEX_SHADER','FRAGMENT_SHADER','COMPILE_STATUS','LINK_STATUS','ARRAY_BUFFER',
    'STATIC_DRAW','DYNAMIC_DRAW','DEPTH_TEST','LEQUAL','BLEND','CULL_FACE','SCISSOR_TEST','FRAMEBUFFER','FLOAT',
    'TRIANGLES','LINES','FRONT','BACK','SRC_ALPHA','ONE_MINUS_SRC_ALPHA','TEXTURE_2D','TEXTURE_WRAP_S',
    'TEXTURE_WRAP_T','CLAMP_TO_EDGE','TEXTURE_MIN_FILTER','TEXTURE_MAG_FILTER','LINEAR','RGBA','UNSIGNED_BYTE','TEXTURE0']) gl[key]=key;
  gl.COLOR_BUFFER_BIT=1;gl.DEPTH_BUFFER_BIT=2;
  gl.createShader=gl.createProgram=()=>({});
  gl.createBuffer=()=>{const handle={buffer:resources.buffers.length};resources.buffers.push(handle);return handle;};
  gl.createTexture=()=>{const handle={texture:resources.textures.length};resources.textures.push(handle);return handle;};
  gl.getShaderParameter=gl.getProgramParameter=()=>true;
  gl.getAttribLocation=(_p,name)=>name;gl.getUniformLocation=(_p,name)=>name;
  const record=(key,args)=>calls.push([key,...args.map(v=>v instanceof Float32Array?Array.from(v):v)]);
  for (const key of ['shaderSource','compileShader','deleteShader','attachShader','linkProgram','deleteProgram',
    'vertexAttrib1f','vertexAttrib2f','vertexAttrib3f','bindFramebuffer','enable','depthFunc','depthMask','disable',
    'clearColor','clear','useProgram','uniformMatrix4fv','uniform1f','blendFunc','cullFace','viewport',
    'deleteBuffer','bindTexture','texParameteri','texImage2D','activeTexture','deleteTexture'])
    gl[key]=(...args)=>record(key,args);
  let boundBuffer,useTexture=0;
  const sizes=new Map(),enabled=new Set(),attributes=new Map(),uniforms=new Map();
  for (const [key,size] of [['uniform2f',2],['uniform3f',3],['uniform4f',4]]) {
    gl[key]=(location,...values)=>{
      assert.equal(values.length,size);
      assert.ok(values.every(Number.isFinite),`${location}: non-finite uniform`);
      uniforms.set(location,values);record(key,[location,...values]);
    };
  }
  gl.uniform3fv=(location,values)=>{assert.ok(values.length%3===0);assert.ok([...values].every(Number.isFinite));record('uniform3fv',[location,values]);};
  gl.bindBuffer=(target,handle)=>{boundBuffer=handle;record('bindBuffer',[target,handle]);};
  gl.bufferData=(target,data,usage)=>{sizes.set(boundBuffer,data.byteLength);record('bufferData',[target,data,usage]);};
  gl.enableVertexAttribArray=location=>{enabled.add(location);record('enableVertexAttribArray',[location]);};
  gl.disableVertexAttribArray=location=>{enabled.delete(location);record('disableVertexAttribArray',[location]);};
  gl.vertexAttribPointer=(location,size,type,normalized,stride,offset)=>{
    assert.equal(type,location==='aMaterialClass'?gl.UNSIGNED_BYTE:gl.FLOAT);
    if(location==='aMaterialClass'){assert.equal(size,1);assert.equal(normalized,false);}
    attributes.set(location,{buffer:boundBuffer,size,stride,offset,componentBytes:type===gl.UNSIGNED_BYTE?1:4});
    record('vertexAttribPointer',[location,size,type,normalized,stride,offset]);
  };
  gl.uniform1i=(location,value)=>{if(location==='uUseTexture')useTexture=value;record('uniform1i',[location,value]);};
  gl.drawArrays=(primitive,first,count)=>{
    for(const location of enabled) {
      const attribute=attributes.get(location);
      assert.ok(attribute,`${location}: enabled attribute has no buffer binding`);
      const {buffer,size,stride,offset,componentBytes}=attribute;
      const required=count===0?0:offset+(first+count-1)*(stride||size*componentBytes)+size*componentBytes;
      assert.ok(sizes.get(buffer)>=required,
        `${primitive} ${location}: ${sizes.get(buffer)} bytes cannot cover ${first}+${count} vertices (${required} bytes)`);
    }
    const aperture=uniforms.get('uSideAperture');
    if(aperture?.[3]){
      const v=Object.values(ONEILL_CYLINDER_VIEWPORTS).find(v=>v.position.every((x,i)=>Object.is(x,aperture[i])));
      assert.ok(v,'aperture must identify an existing, physical window');
      assert.deepEqual(aperture,[...v.position,v.id==='oneill-center'?-2:Math.sign(v.position[0])]);
      assert.deepEqual(uniforms.get('uSideHalfSize'),[v.size[1]/2,v.size[2]/2]);
      assert.equal(primitive,gl.TRIANGLES);
      assert.ok(count>0,'a side aperture must draw real geometry');
      assert.equal(useTexture,0,'side aperture draws must not sample the retained center texture');
      record('apertureDraw',[...aperture]);
    }
    if(primitive===gl.LINES) {
      assert.equal(aperture?.[3]??0,0,'clear aperture before room and object lines');
      assert.equal(enabled.has('aTexCoord'),false,'line vertices must not consume the solid UV buffer');
      assert.equal(useTexture,0,'line colors must not be sampled from the viewport image');
    }
    record('drawArrays',[primitive,first,count]);
  };
  return {gl,calls,resources};
}
const keys=['solidPositions','solidColors','normals','emissions','texCoords'],loc=['aPosition','aColor','aNormal','aEmission','aTexCoord'],count=2*7128;
const models=['male','female'].map(createStandingReferenceRendererBatchDraftV1);assert.deepEqual(models.map(m=>m.batchHash),['sha256:ea4a288fddf737dba9569ef397601ec8a9ff9a064dbb45beb5a91eeae33265f1','sha256:b9a0af2849f6a66cff81e4d55d7613f5174eadf3c35ca03b0dd6b2f24b01be6d']);assert.ok(models.every(m=>Object.values(m.authority).every(x=>x===false)));
function combined(){const out=Object.fromEntries(keys.map(k=>[k,new Float32Array(models.reduce((n,m)=>n+m.batch[k].length,0))]));for(const k of keys){let at=0;for(let i=0;i<2;i++){const a=models[i].batch[k];if(k==='solidPositions')for(let j=0;j<a.length;j+=3){a[j]+=i?2:-2;a[j+2]-=3.6;}out[k].set(a,at);at+=a.length;}}return out;}
const expected=combined();assert.equal(expected.solidPositions.length,count*3);const sha=a=>createHash('sha256').update(Buffer.from(new Float32Array(a).buffer)).digest('hex');const expectedHashes=Object.fromEntries(keys.map(k=>[k,sha(expected[k])]));
const perspective=()=>{const f=1/Math.tan(Math.PI/6),n=.05,z=50;return new Float32Array([f,0,0,0,0,f,0,0,0,0,(z+n)/(n-z),-1,0,0,2*z*n/(n-z),0]);};
function pose(x=0){return {transform:{position:{x,y:.95,z:1.8},orientation:{x:0,y:0,z:0,w:1}},views:[-.032,.032].map((dx,eye)=>({eye,projectionMatrix:perspective(),transform:{inverse:{matrix:new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,-x-dx,-.95,-1.8,1])}}}))};}
function frameCompanionDraws(calls,handles){let vp,eye,view,bind,attrs=new Map(),enabled=new Set(),out=[];for(const c of calls){if(c[0]==='viewport')vp=c.slice(1);if(c[0]==='uniform3f'&&c[1]==='uEyePosition')eye=c.slice(2);if(c[0]==='uniformMatrix4fv'&&c[1]==='uView')view=c[3];if(c[0]==='bindBuffer')bind=c[2];if(c[0]==='enableVertexAttribArray')enabled.add(c[1]);if(c[0]==='disableVertexAttribArray')enabled.delete(c[1]);if(c[0]==='vertexAttribPointer')attrs.set(c[1],bind);if(c[0]==='drawArrays'&&c[2]===0&&c[3]===count&&loc.every((k,i)=>attrs.get(k)===handles[i]&&enabled.has(k)))out.push({viewport:vp,eye,view,handles:loc.map(k=>attrs.get(k).buffer),materialClassEnabled:enabled.has('aMaterialClass')});}return out;}
async function enter({admit=false,abortBefore=false,abortDuring=false,failFrame=false}={}){
 const {gl,calls,resources}=createTrackedGl();gl.NO_ERROR=0;gl.getError=()=>0;const callbacks={},canvasEvents=new Map(),frameEvents=[],progress=[],requests=[],ended=[];
 const controller=new AbortController();if(abortBefore)controller.abort();
 let frameCount=0,factoryCount=0,disposeCount=0,ends=0,scheduled=0,handles=[],sourceUploads=[],fail=failFrame;
 const session={inputSources:[],visibilityState:'visible',renderState:{},updateRenderState(s){Object.assign(this.renderState,s);},requestReferenceSpace:async()=>({}),addEventListener(n,f){callbacks[n]=f},removeEventListener(n,f){if(callbacks[n]===f)delete callbacks[n]},requestAnimationFrame(f){callbacks.frame=f;scheduled++;},end:async()=>{ends++;callbacks.end?.()}};
 const canvas={getContext:(type)=>{assert.equal(type,'webgl');return gl;},addEventListener:(n,f)=>canvasEvents.set(n,f),removeEventListener:(n,f)=>{if(canvasEvents.get(n)===f)canvasEvents.delete(n)}};
 const memory=new Map(),storage={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)};
 const cubeScene=createHolodeckCubeScene({store:createHolodeckCubeStore({storage})});
 const originalDraw=gl.drawArrays;gl.drawArrays=(...args)=>{if(fail&&args[2]===count){fail=false;throw Error('synthetic exact frame fault');}return originalDraw(...args);};
 const result=await enterHolodeckBaseline({navigatorRef:{xr:{requestSession:async(mode,opts)=>{requests.push({mode,opts});return session}},getGamepads:()=>[]},canvas,xrWebGLLayerCtor:class{constructor(){this.framebuffer={testOnly:true};}getViewport(v){return {x:v.eye*400,y:0,width:400,height:400}}},cubeScene,signal:controller.signal,onSession:()=>{if(abortDuring)controller.abort()},onSessionEnd:s=>ended.push(s),onFrame:v=>frameEvents.push(v),onEntryProgress:v=>progress.push(v),
 rendererFactory:args=>{factoryCount++;const r=createHolodeckRoomRenderer(args);if(admit){const before=resources.buffers.length,at=calls.length;r.setStaticCompanions(combined());handles=resources.buffers.slice(before);assert.equal(handles.length,5);const uploads=calls.slice(at).filter(c=>c[0]==='bufferData');assert.equal(uploads.length,5);sourceUploads=uploads.map((c,i)=>({key:keys[i],hash:sha(c[2])}));assert.deepEqual(Object.fromEntries(sourceUploads.map(x=>[x.key,x.hash])),expectedHashes);}
 return {...r,drawFrame:(...args)=>{frameCount++;return r.drawFrame(...args)},dispose:()=>{disposeCount++;r.dispose()}};}});
 const step=(time,x=0)=>{const start=calls.length,cb=callbacks.frame;assert.ok(cb);cb(time,{session,getViewerPose:()=>pose(x),getPose:()=>null});return {draws:frameCompanionDraws(calls.slice(start),handles),calls:calls.length-start};};
 return {result,session,controller,step,callbacks,frameEvents,progress,requests,ended,handles,sourceUploads,calls,resources,memory,counts:()=>({frameCount,factoryCount,disposeCount,ends,scheduled})};}
function assertStereo(frame){assert.equal(frame.draws.length,2);for(let i=0;i<2;i++){assert.deepEqual(frame.draws[i].viewport,[i*400,0,400,400]);assert.equal(frame.draws[i].materialClassEnabled,false);}assert.ok(Math.abs(Math.abs(frame.draws[0].eye[0]-frame.draws[1].eye[0])-.064)<1e-6);assert.deepEqual(frame.draws[0].handles,frame.draws[1].handles);}
function deletes(s){return s.handles.map(h=>s.calls.filter(c=>c[0]==='deleteBuffer'&&c[1]===h).length);}
test('normal entry rendererFactory neutral metric reference lifecycle (synthetic XR and mock GL only)',async()=>{
const before=await enter({abortBefore:true});assert.equal(before.result.ok,false);assert.equal(before.requests.length,0);assert.equal(before.counts().factoryCount,0);
const during=await enter({abortDuring:true});assert.equal(during.result.ok,false);assert.equal(during.requests.length,1);assert.equal(during.counts().factoryCount,0);assert.equal(during.counts().ends,1);
const active=await enter({admit:true});assert.equal(active.result.ok,true);assert.equal(active.requests[0].mode,'immersive-vr');assert.equal(active.result.referenceSpaceType,'local-floor');
const first=active.step(0),second=active.step(20,.2);assertStereo(first);assertStereo(second);assert.deepEqual(first.draws.map(x=>x.handles),second.draws.map(x=>x.handles));assert.ok(Math.abs(second.draws[0].eye[0]-first.draws[0].eye[0]-.2)<1e-6);assert.equal(active.frameEvents.length,2);assert.ok(active.frameEvents.every(x=>x.poseAvailable&&x.viewCount===2));assert.equal(active.progress.filter(x=>x.stage==='first-view'&&x.state==='ready').length,1);
const prior=active.callbacks.frame;await active.session.end();const endedCalls=active.calls.length,endedFrameCount=active.counts().frameCount;prior(40,{session:active.session,getViewerPose:()=>pose()});assert.equal(active.calls.length,endedCalls);assert.equal(active.counts().frameCount,endedFrameCount);assert.equal(active.counts().disposeCount,1);assert.deepEqual(deletes(active),[1,1,1,1,1]);assert.equal(active.ended.length,1);
const reentry=await enter();assert.equal(reentry.result.ok,true);assert.equal(reentry.handles.length,0);assert.equal(reentry.step(0).draws.length,0);reentry.controller.abort();await Promise.resolve();assert.equal(reentry.counts().disposeCount,1);assert.equal(reentry.counts().ends,1);
const fault=await enter({admit:true,failFrame:true});assert.equal(fault.result.ok,true);const faultCb=fault.callbacks.frame;fault.step(0);await Promise.resolve();assert.equal(fault.counts().disposeCount,1);assert.equal(fault.counts().ends,1);assert.deepEqual(deletes(fault),[1,1,1,1,1]);assert.ok(fault.progress.some(e=>e.stage==='frame-render'&&e.state==='failed'));const afterFault=fault.calls.length;faultCb(20,{session:fault.session,getViewerPose:()=>pose()});assert.equal(fault.calls.length,afterFault);
assert.deepEqual(Object.fromEntries(keys.map(k=>[k,sha(combined()[k])])),expectedHashes);
});
