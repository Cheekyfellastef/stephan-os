import test from 'node:test';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  createHolodeckCapabilityObserver,
  classifyHolodeckDevice,
  inspectHolodeckBaselineCapabilities,
} from '../apps/spatial-bridge/holodeck-baseline-v0.mjs';
import { createHolodeckRoomGeometry, createHolodeckCubeGeometry, createHolodeckRoomRenderer } from '../apps/spatial-bridge/holodeck-room-v1.mjs';

const questEntry = readFileSync(new URL('../apps/spatial-bridge/quest-entry.html', import.meta.url), 'utf8');
const manifest = JSON.parse(readFileSync(new URL('../apps/spatial-bridge/app.json', import.meta.url), 'utf8'));

test('Holodeck Baseline device classification stays bounded', () => {
  assert.equal(classifyHolodeckDevice('OculusBrowser Quest 3'), 'Quest/browser');
  assert.equal(classifyHolodeckDevice('desktop browser'), 'browser');
});

test('Holodeck capability probe fails closed without WebXR', async () => {
  const capability = await inspectHolodeckBaselineCapabilities({ navigatorRef: { userAgent: 'desktop' } });
  assert.equal(capability.webxrAvailable, false);
  assert.equal(capability.immersiveSupported, false);
  assert.equal(capability.session, 'fallback');
});

test('Holodeck capability probe reports support without claiming a live session', async () => {
  const capability = await inspectHolodeckBaselineCapabilities({
    navigatorRef: {
      userAgent: 'OculusBrowser Quest',
      xr: { isSessionSupported: async (mode) => mode === 'immersive-vr' },
    },
  });
  assert.equal(capability.webxrAvailable, true);
  assert.equal(capability.immersiveSupported, true);
  assert.equal(capability.session, 'fallback');
  assert.equal(capability.device, 'Quest/browser');
});

test('Quest entry exposes the Spatial Workspace starting card', () => {
  assert.match(questEntry, /Stephanos Spatial Workspace/);
  assert.match(questEntry, /Starting Simulation · Holodeck Chamber/);
  assert.match(questEntry, /Enter Spatial Workspace/);
  assert.match(questEntry, /Inspect Local Projection/);
  assert.match(questEntry, /Open VR Research Lab/);
  assert.match(questEntry, /WebXR available/);
  assert.match(questEntry, /Backend route/);
  assert.match(questEntry, /enterHolodeckBaseline/);
});

test('Holodeck room geometry includes the chamber and first idea cube', () => {
  const geometry = createHolodeckRoomGeometry();
  assert.ok(geometry.vertexCount > 300);
  assert.equal(geometry.positions.length, geometry.colors.length);
  assert.equal(geometry.positions.length, geometry.vertexCount * 3);
  assert.deepEqual(geometry.ideaCube.center, [0, 0.9166, -2.2]);
  assert.equal(geometry.ideaCube.size, 0.057);
  const {room: {halfWidth, frontZ, backZ}, solidPositions} = geometry;
  assert.deepEqual({halfWidth, frontZ, backZ}, {halfWidth: 10, frontZ: -15, backZ: 3});
  assert.equal(2 * halfWidth * (backZ - frontZ), 360);
  const floors = new Set();
  for (let i = 0; i < solidPositions.length; i += 3) {
    if (solidPositions[i + 1] === 0) floors.add(solidPositions[i] + ',' + solidPositions[i + 2]);
  }
  for (const corner of ['-10,-15', '10,-15', '-10,3', '10,3']) assert.ok(floors.has(corner), 'missing rendered floor corner ' + corner);
  assert.equal(geometry.room.height, 3.2);
});

test('manifest separates source readiness from physical immersive proof', () => {
  assert.equal(manifest.authority, 'read-only');
  assert.equal(manifest.capabilities.includes('webxr-holodeck-baseline-source'), true);
  assert.equal(manifest.capabilities.includes('spatial-workspace-starting-chamber-v1'), true);
  assert.equal(manifest.capabilities.includes('idea-cube-visual-primitive'), true);
  assert.equal(manifest.questDistribution.immersiveRendererSourceReady, true);
  assert.equal(manifest.questDistribution.immersiveRendererReady, false);
  assert.equal(manifest.questDistribution.proofPending, true);
});

const settle = async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); };
function deferred() {
  let resolve;
  return { promise: new Promise(yes => { resolve = yes; }), resolve: value => resolve(value) };
}
function fixture({ inspect } = {}) {
  const windowRef = new EventTarget(), documentRef = new EventTarget(), xr = new EventTarget();
  documentRef.hidden = false;
  let supported = false, probes = 0, sessionRequests = 0, sequence = 0;
  xr.isSessionSupported = () => { probes += 1; return Promise.resolve(supported); };
  xr.requestSession = () => { sessionRequests += 1; throw new Error('observation cannot request XR'); };
  const navigatorRef = { xr, userAgent: 'Edge Windows' }, timers = new Map(), observed = [];
  const observer = createHolodeckCapabilityObserver({
    windowRef, documentRef, navigatorRef, ...(inspect ? { inspect } : {}),
    setTimeoutRef: callback => { const id = ++sequence; timers.set(id, callback); return id; },
    clearTimeoutRef: id => timers.delete(id),
    onCapability: (capability, options) => observed.push({ capability, options }),
  });
  return { observer, windowRef, documentRef, xr, navigatorRef, timers, observed,
    setSupported(value) { supported = value; },
    get probes() { return probes; }, get sessionRequests() { return sessionRequests; },
    async runTimers() { const callbacks = [...timers.values()]; timers.clear(); callbacks.forEach(callback => callback()); await settle(); },
    pagehide(persisted) { const event = new Event('pagehide'); Object.defineProperty(event, 'persisted', { value: persisted }); windowRef.dispatchEvent(event); },
  };
}

test('real XRSystem devicechange automatically reconciles connect and disconnect; window events cannot impersonate it', async () => {
  const h = fixture();
  await h.observer.start();
  assert.equal(h.observed.at(-1).capability.immersiveSupported, false);
  h.setSupported(true);
  h.windowRef.dispatchEvent(new Event('devicechange'));
  assert.equal(h.timers.size, 0);
  h.xr.dispatchEvent(new Event('devicechange'));
  await h.runTimers();
  assert.equal(h.observed.at(-1).capability.immersiveSupported, true);
  assert.equal(h.observed.at(-1).capability.session, 'fallback');
  h.setSupported(false);
  h.xr.dispatchEvent(new Event('devicechange'));
  await h.runTimers();
  assert.equal(h.observed.at(-1).capability.immersiveSupported, false);
  assert.equal(h.sessionRequests, 0);
  h.observer.stop();
});

test('focus and visibility return refresh real capability without polling or duplicate start listeners', async () => {
  const h = fixture();
  await h.observer.start(); await h.observer.start();
  assert.equal(h.probes, 1); assert.equal(h.timers.size, 0);
  h.setSupported(true);
  h.windowRef.dispatchEvent(new Event('focus'));
  await h.runTimers();
  assert.equal(h.probes, 2);
  h.documentRef.hidden = true; h.documentRef.dispatchEvent(new Event('visibilitychange'));
  h.xr.dispatchEvent(new Event('devicechange')); h.windowRef.dispatchEvent(new Event('focus'));
  assert.equal(h.timers.size, 0);
  h.setSupported(false);
  h.documentRef.hidden = false; h.documentRef.dispatchEvent(new Event('visibilitychange'));
  await h.runTimers();
  assert.equal(h.observed.at(-1).capability.immersiveSupported, false);
  assert.equal(h.probes, 3); assert.equal(h.timers.size, 0);
  h.observer.stop();
});

test('every direct refresh rejects older results, including lifecycle reason preservation', async () => {
  const old = deferred(), current = deferred(); let calls = 0;
  const h = fixture({ inspect: () => (++calls === 1 ? old.promise : current.promise) });
  const first = h.observer.start();
  const second = h.observer.refresh({ preserveReason: true });
  current.resolve({ immersiveSupported: true, reason: 'new', session: 'fallback' }); await second;
  old.resolve({ immersiveSupported: false, reason: 'old', session: 'fallback' }); await first;
  assert.equal(h.observed.length, 1);
  assert.equal(h.observed[0].capability.reason, 'new');
  assert.equal(h.observed[0].options.preserveReason, true);
  h.observer.stop();
});

test('device event invalidates a pending result before its debounced replacement begins', async () => {
  const old = deferred(); let calls = 0;
  const h = fixture({ inspect: () => ++calls === 1 ? old.promise : Promise.resolve({ immersiveSupported: true }) });
  const initial = h.observer.start();
  h.xr.dispatchEvent(new Event('devicechange'));
  old.resolve({ immersiveSupported: false }); await initial;
  assert.equal(h.observed.length, 0);
  await h.runTimers();
  assert.equal(h.observed.at(-1).capability.immersiveSupported, true);
  h.observer.stop();
});

test('hidden page cancels queued work and excludes in-flight results', async () => {
  const pending = deferred();
  const h = fixture({ inspect: () => pending.promise });
  const initial = h.observer.start();
  h.xr.dispatchEvent(new Event('devicechange'));
  assert.equal(h.timers.size, 1);
  h.documentRef.hidden = true; h.documentRef.dispatchEvent(new Event('visibilitychange'));
  pending.resolve({ immersiveSupported: true }); await initial; await h.runTimers();
  assert.equal(h.timers.size, 0); assert.equal(h.observed.length, 0);
  h.observer.stop();
});

test('BFCache suspension excludes late results and resumes once; permanent stop detaches every listener', async () => {
  const pending = deferred(); let calls = 0;
  const h = fixture({ inspect: () => ++calls === 1 ? pending.promise : Promise.resolve({ immersiveSupported: true }) });
  const initial = h.observer.start();
  h.pagehide(true);
  pending.resolve({ immersiveSupported: false }); await initial;
  assert.equal(h.observed.length, 0);
  h.windowRef.dispatchEvent(new Event('pageshow')); await h.runTimers();
  assert.equal(h.observed.length, 1);
  for (let i = 0; i < 3; i += 1) { h.pagehide(true); h.windowRef.dispatchEvent(new Event('pageshow')); }
  assert.equal(h.timers.size, 1); await h.runTimers();
  assert.equal(h.observed.length, 2);
  h.pagehide(false);
  h.xr.dispatchEvent(new Event('devicechange')); h.windowRef.dispatchEvent(new Event('focus'));
  h.windowRef.dispatchEvent(new Event('pageshow')); h.documentRef.dispatchEvent(new Event('visibilitychange'));
  await h.runTimers();
  assert.equal(h.observed.length, 2); assert.equal(h.timers.size, 0);
  assert.equal(await h.observer.refresh(), null);
});

test('event bursts create one bounded queued observation and stopping/restarting does not adopt an old result', async () => {
  const pending = deferred(); let calls = 0;
  const h = fixture({ inspect: () => ++calls === 1 ? pending.promise : Promise.resolve({ immersiveSupported: true }) });
  const initial = h.observer.start();
  for (let i = 0; i < 50; i += 1) h.xr.dispatchEvent(new Event('devicechange'));
  assert.equal(h.timers.size, 1);
  h.observer.stop(); await h.observer.start();
  pending.resolve({ immersiveSupported: false }); await initial; await h.runTimers();
  assert.equal(h.observed.length, 1); assert.equal(h.observed[0].capability.immersiveSupported, true);
  h.observer.stop();
});

test('probe rejection fails closed and stopping excludes a late rejection', async () => {
  const h = fixture({ inspect: () => Promise.reject(new Error('runtime unavailable')) });
  await h.observer.start();
  assert.equal(h.observed[0].capability.immersiveSupported, false);
  assert.match(h.observed[0].capability.reason, /runtime unavailable/);
  h.observer.stop();
});

test('actual page projection cannot enable Enter or replace session reason while lifecycle is busy', () => {
  const html = readFileSync(new URL('../apps/spatial-bridge/quest-entry.html', import.meta.url), 'utf8');
  const start = html.indexOf('    function applyCapabilities(');
  const end = html.indexOf('    async function refreshCapabilities(', start);
  assert.ok(start > 0 && end > start);
  let busy = true;
  const context = vm.createContext({ lastCapability: null, livingWorld: null,
    workspaceEntry: { isBusy: () => busy }, enterButton: { disabled: true },
    webxrStatus: {}, deviceStatus: {}, sessionReason: { textContent: 'active session' },
  });
  vm.runInContext(html.slice(start, end) + '\napply = applyCapabilities;', context);
  context.apply({ immersiveSupported: true, device: 'browser', reason: 'available' });
  assert.equal(context.enterButton.disabled, true); assert.equal(context.sessionReason.textContent, 'active session');
  busy = false;
  context.apply({ immersiveSupported: true, device: 'browser', reason: 'available' });
  assert.equal(context.enterButton.disabled, false); assert.equal(context.sessionReason.textContent, 'available');
  context.livingWorld = {};
  context.apply({ immersiveSupported: true, device: 'browser', reason: 'available' });
  assert.equal(context.enterButton.disabled, true, 'upper living deck owns the desktop canvas');
  context.livingWorld = null;
  context.apply({ immersiveSupported: true, device: 'browser', reason: 'available' });
  assert.equal(context.enterButton.disabled, false);
});

function createRoomOptimizationProbe() {
  const gl={drawingBufferWidth:800,drawingBufferHeight:400},bound=new Map(),sizes=new Map(),enabled=new Set(),attributes=new Map();
  const cubeHandles=[],cubeUploads=[],elementUploads=[],arrays=[],elements=[];
  let initialized=false,viewport=null;
  for(const key of ['VERTEX_SHADER','FRAGMENT_SHADER','COMPILE_STATUS','LINK_STATUS','ARRAY_BUFFER','ELEMENT_ARRAY_BUFFER','STATIC_DRAW','DYNAMIC_DRAW','DEPTH_TEST','LEQUAL','BLEND','CULL_FACE','SCISSOR_TEST','FRAMEBUFFER','FLOAT','TRIANGLES','LINES','FRONT','BACK','SRC_ALPHA','ONE_MINUS_SRC_ALPHA','TEXTURE_2D','TEXTURE_WRAP_S','TEXTURE_WRAP_T','CLAMP_TO_EDGE','TEXTURE_MIN_FILTER','TEXTURE_MAG_FILTER','LINEAR','RGBA','UNSIGNED_BYTE','UNSIGNED_SHORT','TEXTURE0'])gl[key]=key;
  gl.COLOR_BUFFER_BIT=1;gl.DEPTH_BUFFER_BIT=2;gl.NO_ERROR=0;gl.getError=()=>0;
  gl.createShader=gl.createProgram=gl.createBuffer=gl.createTexture=()=>({});
  gl.getShaderParameter=gl.getProgramParameter=()=>true;
  gl.getAttribLocation=(_p,key)=>key;gl.getUniformLocation=(_p,key)=>key;
  for(const key of ['shaderSource','compileShader','deleteShader','attachShader','linkProgram','deleteProgram','vertexAttrib1f','vertexAttrib2f','vertexAttrib3f','bindFramebuffer','enable','depthFunc','depthMask','disable','clearColor','clear','useProgram','uniformMatrix4fv','uniform1f','uniform1i','uniform2f','uniform3f','uniform4f','uniform3fv','blendFunc','cullFace','deleteBuffer','bindTexture','texParameteri','texImage2D','activeTexture','deleteTexture'])gl[key]=()=>{};
  gl.viewport=(...coords)=>{viewport=coords;};
  gl.bindBuffer=(target,handle)=>bound.set(target,handle);
  gl.bufferData=(target,data)=>{
    const handle=bound.get(target);assert.ok(handle);sizes.set(handle,data.byteLength);
    if(!initialized&&target===gl.ARRAY_BUFFER&&data instanceof Float32Array&&data.length===0)cubeHandles.push(handle);
    if(initialized&&target===gl.ARRAY_BUFFER&&cubeHandles.includes(handle))cubeUploads.push({slot:cubeHandles.indexOf(handle),bytes:new Uint8Array(data.buffer,data.byteOffset,data.byteLength).slice()});
    if(initialized&&target===gl.ELEMENT_ARRAY_BUFFER){assert.ok(data instanceof Uint16Array);elementUploads.push({viewport:[...viewport],indices:data.slice()});}
  };
  gl.bufferSubData=(target,offset,data)=>{assert.ok(sizes.get(bound.get(target))>=offset+data.byteLength);};
  gl.enableVertexAttribArray=key=>enabled.add(key);gl.disableVertexAttribArray=key=>enabled.delete(key);
  gl.vertexAttribPointer=(key,size,type,normalized,stride,offset)=>{
    const componentBytes=type===gl.UNSIGNED_BYTE?1:4;
    assert.ok(type===gl.UNSIGNED_BYTE||type===gl.FLOAT);
    attributes.set(key,{handle:bound.get(gl.ARRAY_BUFFER),size,componentBytes,stride,offset});
  };
  gl.drawArrays=(mode,first,count)=>{
    for(const key of enabled){const attr=attributes.get(key);assert.ok(attr,key);const bytes=count===0?0:attr.offset+(first+count-1)*(attr.stride||attr.size*attr.componentBytes)+attr.size*attr.componentBytes;assert.ok(sizes.get(attr.handle)>=bytes,key);}
    if(initialized)arrays.push({mode,first,count,viewport:[...viewport]});
  };
  gl.drawElements=(mode,count,type,offset)=>{
    assert.equal(mode,gl.TRIANGLES);assert.equal(type,gl.UNSIGNED_SHORT);assert.equal(offset,0);
    assert.equal(count,elementUploads.at(-1).indices.length);assert.deepEqual(viewport,elementUploads.at(-1).viewport);
    elements.push({count,viewport:[...viewport]});
  };
  return {gl,cubeHandles,cubeUploads,elementUploads,arrays,elements,begin(){
    assert.equal(cubeHandles.length,6);initialized=true;cubeUploads.length=elementUploads.length=arrays.length=elements.length=0;
  }};
}
function optimizationStereoFixture(yaws=[0,0]){
  const matrix=(x,yaw)=>{const c=Math.cos(yaw),s=Math.sin(yaw);return new Float32Array([c,0,-s,0,0,1,0,0,s,0,c,0,x,-1.7,-12,1]);};
  const views=yaws.map((yaw,eye)=>({eye,projectionMatrix:matrix(0,0),transform:{inverse:{matrix:matrix(eye?.032:-.032,yaw)}}}));
  const frame={session:{renderState:{baseLayer:{framebuffer:{},getViewport:v=>({x:v.eye*400,y:0,width:400,height:400})}}}};
  return {frame,pose:{views},navigation:{x:0,y:0,z:0,yaw:0,deckFloorY:0,renderAllowed:true}};
}
test('actual room renderer uploads exact original cube batch bytes once and draws each actual eye',()=>{
  const probe=createRoomOptimizationProbe(),renderer=createHolodeckRoomRenderer({gl:probe.gl,gateRoomPreview:true});
  try{
    const keys=['solidPositions','solidColors','normals','emissions','positions','colors'];
    for(const sample of [null,90,144]){
      const state={frameRateSample:sample,cubes:[
        {id:'small',position:[-0,1,-2],orientation:[0,0,0,1],size:.057,targeted:true},
        {id:'large',position:[.28,.9451,-2.2],orientation:[0,.7071067811865475,0,.7071067811865476],size:.114}],pointers:[{origin:[0,.9,0],direction:[0,0,-1],distance:1.2,kind:sample===144?'xbox':'quest',targeted:sample!==144}]};
      const parts=state.cubes.map((cube,i)=>createHolodeckCubeGeometry({...cube,frameRateSample:sample,pointers:i===0?state.pointers:[]}));
      const fixture=optimizationStereoFixture();
      probe.begin();assert.deepEqual(renderer.drawFrame(fixture.frame,{}, {...fixture,cube:state}),{poseAvailable:true,viewCount:2});
      assert.equal(probe.cubeUploads.length,6);
      for(let i=0;i<keys.length;i++){const original=new Float32Array(parts.flatMap(part=>Array.from(part[keys[i]])));assert.equal(probe.cubeUploads[i].slot,i);assert.deepEqual(probe.cubeUploads[i].bytes,new Uint8Array(original.buffer));}
      for(const x of [0,400])assert.deepEqual(probe.arrays.filter(d=>d.viewport[0]===x&&d.mode===probe.gl.TRIANGLES&&d.count===36).map(d=>d.first).sort((a,b)=>a-b),[0,0,36,36]);
    }
  }finally{renderer.dispose();}
});
test('actual unified renderer retains exact parallel and canted canopy upload and draw order per eye',()=>{
  const probe=createRoomOptimizationProbe(),renderer=createHolodeckRoomRenderer({gl:probe.gl,gateRoomPreview:true,manufacturingUnifiedSourcePreview:true,allowUnifiedXr:true});
  try{
    const positions=renderer.geometry.domeGlass.solidPositions,centres=[];
    for(let i=0;i<positions.length;i+=9)centres.push([(positions[i]+positions[i+3]+positions[i+6])/3,(positions[i+1]+positions[i+4]+positions[i+7])/3,(positions[i+2]+positions[i+5]+positions[i+8])/3]);
    assert.ok(centres.length>0);
    const original=view=>{const depth=([x,y,z])=>view[2]*x+view[6]*y+view[10]*z;return Uint16Array.from(centres.map((centre,i)=>({i,z:depth(centre)})).sort((a,b)=>a.z-b.z||a.i-b.i).flatMap(({i})=>[3*i,3*i+1,3*i+2]));};
    for(const yaws of [[0,0],[.1,-.1],[.2,.2]]){
      const fixture=optimizationStereoFixture(yaws);probe.begin();
      assert.deepEqual(renderer.drawFrame(fixture.frame,{},fixture),{poseAvailable:true,viewCount:2});
      assert.equal(probe.elementUploads.length,2);assert.equal(probe.elements.length,2);
      for(let i=0;i<2;i++){assert.deepEqual(probe.elementUploads[i].indices,original(fixture.pose.views[i].transform.inverse.matrix));assert.deepEqual(probe.elements[i].viewport,[i*400,0,400,400]);}
    }
  }finally{renderer.dispose();}
});
