import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
import {createGateExteriorOwner} from '../apps/spatial-bridge/gate-exterior-owner.mjs';
import {createGateExteriorBatch,validateProceduralOneillPositions,habitatPlanarPanes,habitatPlanarOpening} from '../apps/spatial-bridge/gate-exterior-batch.mjs';
import {apertureRectangles,aim,hitTriangle,rayPlan} from '../apps/spatial-bridge/oneill-pass-plan.mjs';
import {SPEC,REGIONS,createProceduralOneillGeometry,createProceduralOneillOwner} from '../apps/spatial-bridge/procedural-oneill.mjs';
const source=name=>fs.readFileSync(new URL('../apps/spatial-bridge/'+name,import.meta.url));

{
const fixturePlacement={worldTranslation:[0,-11.2,0],buildingEnvelope:[[-15.2,-8.65,-15.2],[10.2,13.9,24.65]]};
const mock=()=>{
 const names='ARRAY_BUFFER_BINDING CURRENT_PROGRAM VIEWPORT SCISSOR_BOX DEPTH_WRITEMASK DEPTH_FUNC DEPTH_CLEAR_VALUE DEPTH_TEST BLEND CULL_FACE SCISSOR_TEST LEQUAL ARRAY_BUFFER DYNAMIC_DRAW TRIANGLES FLOAT FRAGMENT_SHADER VERTEX_SHADER HIGH_FLOAT COMPILE_STATUS LINK_STATUS DEPTH_BUFFER_BIT'.split(' ');
 const gl=Object.fromEntries(names.map((n,i)=>[n,i+1]));gl.NO_ERROR=0;
 const log=[],enabled=new Set([gl.BLEND]),state=new Map([[gl.ARRAY_BUFFER_BINDING,'oldBuffer'],[gl.CURRENT_PROGRAM,'oldProgram'],[gl.VIEWPORT,[0,0,500,500]],[gl.SCISSOR_BOX,[2,3,10,20]],[gl.DEPTH_WRITEMASK,false],[gl.DEPTH_FUNC,99],[gl.DEPTH_CLEAR_VALUE,.4]]);
 const ext={VERTEX_ARRAY_BINDING_OES:99,bindVertexArrayOES(v){state.set(99,v)},createVertexArrayOES(){return 'newVao'},deleteVertexArrayOES(){log.push(['deleteVao'])}};state.set(99,'oldVao');
 let fail=false;
 Object.assign(gl,{
  getExtension:n=>n==='OES_vertex_array_object'?ext:null,getShaderPrecisionFormat:()=>({precision:23}),getParameter:k=>state.get(k),isEnabled:k=>enabled.has(k),enable:k=>enabled.add(k),disable:k=>enabled.delete(k),
  createProgram:()=> 'newProgram',deleteProgram:()=>log.push(['deleteProgram']),createShader:t=>'shader'+t,deleteShader:()=>{},shaderSource:(shader,source)=>log.push(['shader',shader,source]),compileShader:()=>{},getShaderParameter:()=>true,attachShader:()=>{},linkProgram:()=>{},getProgramParameter:()=>true,getUniformLocation:(p,n)=>n,getAttribLocation:()=>0,
  createBuffer:()=> 'newBuffer',deleteBuffer:()=>log.push(['deleteBuffer']),bindBuffer:(k,v)=>state.set(gl.ARRAY_BUFFER_BINDING,v),enableVertexAttribArray:()=>{},vertexAttribPointer:()=>{},
  getError:()=>0,useProgram:v=>state.set(gl.CURRENT_PROGRAM,v),viewport:(...v)=>state.set(gl.VIEWPORT,v),scissor:(...v)=>state.set(gl.SCISSOR_BOX,v),
  depthMask:v=>state.set(gl.DEPTH_WRITEMASK,v),depthFunc:v=>state.set(gl.DEPTH_FUNC,v),clearDepth:v=>state.set(gl.DEPTH_CLEAR_VALUE,v),
  clear:bit=>{assert.ok(enabled.has(gl.SCISSOR_TEST));log.push(['clear',bit,state.get(gl.SCISSOR_BOX).slice()])},
  bufferData:(k,v)=>{log.push(['upload',v.length,v[0]])},uniformMatrix4fv:(n,f,m)=>{if(n==='uProjection')log.push(['projection',m[8],m[10],m[14]])},uniform3f:(n,...v)=>log.push(['uniform3f',n,...v]),uniform4f:(n,...v)=>log.push(['uniform4f',n,...v]),
  drawArrays:(kind,start,count)=>{log.push(['draw',count]);if(fail)throw Error('injected draw fault');}
 });
 return {gl,log,state,enabled,setFail:()=>fail=true};
};
const p=(offset)=>[1.6,0,0,0,0,1.6,0,0,offset,0,-50.05/49.95,-1,0,0,-5/49.95,0];
const view=(x)=>[-1,0,0,0,0,1,0,0,0,0,-1,0,x,-1.2,18,1];
test('actual generated geometry, two eye uploads, two scoped depth clears per eye, commits local opaque then glass',async()=>{
 const {gl,log,state,enabled}=mock(),r=await createGateExteriorBatch(gl,fixturePlacement);
 for(const [x,left] of [[-.032,0],[.032,500]]){
 const vp=[left,0,500,500];gl.viewport(...vp);
 const before=JSON.stringify([...state]),e=[...enabled];
 r.drawEye(view(x),p(x),vp,()=>{assert.equal(state.get(gl.CURRENT_PROGRAM),'oldProgram');log.push(['opaque'])},()=>log.push(['glass']));
 assert.equal(JSON.stringify([...state]),before);assert.deepEqual(new Set(enabled),new Set(e));
 }
 const clears=log.filter(x=>x[0]==='clear');assert.deepEqual(clears.map(x=>x[2]),[[0,0,500,500],[0,0,500,500],[500,0,500,500],[500,0,500,500]]);assert.ok(clears.every(x=>x[1]===gl.DEPTH_BUFFER_BIT));
 assert.deepEqual(log.filter(x=>x[0]==='draw').map(x=>x[1]),Array(4).fill(12976*3));assert.equal(log.filter(x=>x[0]==='upload').length,2);
 // The shared owner submits one exact mesh per eye/pass, and all four
 // canonical aperture uniforms are bound without per-pane draw/clear.
 const paneNames=['uLeft','uRight','uFront'];for(let i=0;i<paneNames.length;i++){
  const a=habitatPlanarPanes[i],calls=log.filter(x=>x[0]==='uniform4f'&&x[1]===paneNames[i]);
  assert.equal(calls.length,4);assert(calls.every(x=>JSON.stringify(x.slice(2))===JSON.stringify([a.plane,a.centre,a.half,a.low])));
 }
 const gate=habitatPlanarPanes[3],gateCalls=log.filter(x=>x[0]==='uniform4f'&&x[1]==='uPane');assert.equal(gateCalls.length,4);assert(gateCalls.every(x=>JSON.stringify(x.slice(2))===JSON.stringify([gate.plane,gate.half,gate.low,gate.high])));
 const upper=log.filter(x=>x[0]==='uniform3f'&&x[1]==='uUpper');assert.equal(upper.length,4);assert(upper.every(x=>JSON.stringify(x.slice(2))===JSON.stringify(habitatPlanarPanes.slice(0,3).map(p=>p.high))));
 const fragment=log.find(x=>x[0]==='shader'&&x[2].includes('bool throughPane'));assert(fragment);assert.equal((fragment[2].match(/throughPane\(/g)||[]).length,5);
 const proj=log.filter(x=>x[0]==='projection');assert.equal(proj[0][1],-.032);assert.equal(proj[1][1],-.032);assert.notEqual(proj[0][2],proj[1][2]);assert.equal(proj[2][1],.032);
 assert.deepEqual(log.filter(x=>['draw','opaque','glass'].includes(x[0])).map(x=>x[0]),['draw','draw','opaque','glass','draw','draw','opaque','glass']);
 r.dispose();r.dispose();assert.equal(log.filter(x=>x[0]==='deleteProgram').length,1);assert.equal(log.filter(x=>x[0]==='deleteBuffer').length,1);assert.equal(log.filter(x=>x[0]==='deleteVao').length,1);
 assert.throws(()=>r.drawEye(view(0),p(0),[0,0,500,500],()=>{},()=>{}));
});
test('injected drawing failure restores caller state, no opaque or glass callback; external mesh argument rejected',async()=>{
 const {gl,state,log,setFail}=mock(),r=await createGateExteriorBatch(gl,fixturePlacement),before=JSON.stringify([...state]);setFail();
 assert.throws(()=>r.drawEye(view(0),p(0),[0,0,500,500],()=>assert.fail(),()=>assert.fail()),/fault/);
 assert.equal(JSON.stringify([...state]),before);assert.equal(log.filter(x=>x[0]==='draw').length,1);r.dispose();
 await assert.rejects(()=>createGateExteriorBatch(gl,new Float32Array(SPEC.triangleCount*9)),/placement/);
});
test('no extension or wrong viewport fails closed before drawing',async()=>{
 const a=mock();a.gl.getExtension=()=>null;await assert.rejects(()=>createGateExteriorBatch(a.gl,fixturePlacement),/VAO/);
 const {gl,log}=mock(),r=await createGateExteriorBatch(gl,fixturePlacement);assert.throws(()=>r.drawEye(view(0),p(0),[500,0,500,500],()=>assert.fail(),()=>assert.fail()),/viewport/);assert.equal(log.filter(x=>x[0]==='draw').length,0);r.dispose();
});


test('missing, buried and doubled translations reject before any draw',async()=>{const {gl,log}=mock();await assert.rejects(()=>createGateExteriorBatch(gl),/placement/);for(const worldTranslation of [[0,0,0],[0,-22.4,0],[10,-11.2,0]])await assert.rejects(()=>createGateExteriorBatch(gl,{...fixturePlacement,worldTranslation}),/anchor/);assert.equal(log.filter(x=>x[0]==='upload').length,0);});
}

{
function fixture(){let lost=false,dispose=0,draw=0,built=0;const g={isContextLost:()=>lost};const make=async(gl,p)=>{assert.equal(gl,g);assert.deepEqual(p.worldTranslation,[0,-11.2,0]);assert.deepEqual(p.buildingEnvelope,[[-15.2,-8.65,-15.2],[10.2,13.9,24.65]]);built++;return {dispose(){dispose++},drawEye(){draw++}}};return {g,make,counts:()=>[built,draw,dispose],lose:()=>{lost=true}}}
test('one deferred local build and exact anchor, repeated eye draws reuse one resource and dispose once',async()=>{
 const f=fixture(),owner=createGateExteriorOwner(f.g,{createBatch:f.make});
 assert.equal(owner.getState(),'loading');assert.deepEqual(f.counts(),[0,0,0]);assert.throws(()=>owner.drawEye());await owner.settled;
 assert.equal(owner.getState(),'ready');owner.drawEye();owner.drawEye();owner.drawEye();owner.dispose();owner.dispose();assert.deepEqual(f.counts(),[1,3,1]);assert.equal(owner.getState(),'disposed');assert.throws(()=>owner.drawEye());
});
test('generation/validation/allocation failure settles unavailable, never retries',async()=>{
 const f=fixture();let attempts=0;const owner=createGateExteriorOwner(f.g,{createBatch:async()=>{attempts++;throw Error('fault')}});
 assert.equal(owner.getState(),'loading');await owner.settled;assert.equal(owner.getState(),'unavailable');assert.equal(attempts,1);assert.throws(()=>owner.drawEye());await owner.settled;assert.equal(attempts,1);owner.dispose();
});
test('retired before generation prevents work; retired pending GPU resource is disposed without adoption',async()=>{
 {const f=fixture(),owner=createGateExteriorOwner(f.g,{createBatch:f.make});owner.dispose();await owner.settled;assert.equal(owner.getState(),'disposed');assert.deepEqual(f.counts(),[0,0,0]);}
 {const f=fixture();let deliver,ready;const entered=new Promise(r=>ready=r);const owner=createGateExteriorOwner(f.g,{createBatch:async(...a)=>{ready();await new Promise(r=>deliver=r);return f.make(...a);}});await entered;owner.dispose();deliver();await owner.settled;assert.equal(owner.getState(),'disposed');assert.deepEqual(f.counts(),[1,0,1]);}
});
test('context loss before generation prevents allocation; after readiness prevents drawing',async()=>{
 {const f=fixture(),owner=createGateExteriorOwner(f.g,{createBatch:f.make});f.lose();await owner.settled;assert.equal(owner.getState(),'unavailable');assert.deepEqual(f.counts(),[0,0,0]);}
 {const f=fixture(),owner=createGateExteriorOwner(f.g,{createBatch:f.make});await owner.settled;f.lose();assert.equal(owner.getState(),'unavailable');assert.throws(()=>owner.drawEye());owner.dispose();assert.deepEqual(f.counts(),[1,0,1]);}
});
test('source wiring preserves XR activation and owns both lifecycles, offline epoch and exact additions',()=>{
 const q=source('quest-entry.html').toString('utf8'),x=source('holodeck-baseline-v0.mjs').toString('utf8');
 for(const key of ['previewGateExterior?.dispose();previewGateExterior=null','discardDeckRenderer(false);showGateExterior','hideCompanions();leaveLivingDeck();discardDeckRenderer();','gateExteriorEnabled:true,onGateExteriorStatus:showGateExterior','gateExterior:owner','owner.dispose();previewGateExterior=null'])assert.ok(q.includes(key),key);
 for(const key of ['gateExteriorOwner?.dispose();gateExteriorOwner=null','canvas?.removeEventListener?.(\'webglcontextlost\',gateContextLost)','gateExterior:gateExteriorOwner','if(owns(run))notify(roomOptions.onGateExteriorStatus,state)'])assert.ok(x.includes(key),key);
 assert.ok(x.indexOf('session = await navigatorRef.xr.requestSession')<x.indexOf('gateExteriorOwner=createGateExteriorOwner(gl)'));
 const sw=source('service-worker.js').toString('utf8');for(const name of ['gate-exterior-owner.mjs','gate-exterior-batch.mjs','oneill-pass-plan.mjs','procedural-oneill.mjs'])assert.ok(sw.includes("'./"+name+"'"));
});
test('lost-context disposal exception cannot abort other entry cleanup',async()=>{const f=fixture();const owner=createGateExteriorOwner(f.g,{createBatch:async()=>({drawEye(){},dispose(){throw Error('lost')}})});await owner.settled;f.lose();assert.doesNotThrow(()=>owner.dispose());assert.equal(owner.getState(),'disposed');});
test('procedural geometry is bounded mathematical source, one allocation; Node matches original reference',()=>{
 const owner=createProceduralOneillOwner(),v=owner.acquire();assert.equal(owner.acquire(),v);assert.equal(validateProceduralOneillPositions(v),true);
 assert.equal(v.byteLength,467136);assert.equal(REGIONS.reduce((n,r)=>n+r.count,0),12976);
 // Independent little-endian reference representation in Node; browser admission uses semantic checks, not cross-engine byte equality.
 const bytes=new Uint8Array(v.byteLength),data=new DataView(bytes.buffer);for(let i=0;i<v.length;i++)data.setFloat32(i*4,v[i],true);
 assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),'f3d0b6598faba4211f04ecaac347948dab3a7dbab2d382453699acc752aeb665');
 owner.dispose();assert.throws(()=>owner.acquire());
 const sourceText=source('procedural-oneill.mjs').toString('utf8'),ownerText=source('gate-exterior-owner.mjs').toString('utf8'),batchText=source('gate-exterior-batch.mjs').toString('utf8');
 assert.doesNotMatch(sourceText,/\bimport\s|\bfetch\s*\(|https?:|data:|base64/i);assert.doesNotMatch(ownerText,/\bfetch\s*\(|\bfetchRef\b|new URL|\.f32le/);
 assert.doesNotMatch(batchText,/\bfetch\s*\(|\.f32le|crypto\.subtle/);
 assert.equal((batchText.match(/generated\.acquire\(/g)||[]).length,1);
});
test('typed count, finite, radius, cap fan, relief bounds and nondegenerate geometry are enforced',()=>{
 const valid=createProceduralOneillGeometry(),mutate=fn=>{const v=valid.slice();fn(v);return v};
 assert.throws(()=>validateProceduralOneillPositions(new Float64Array(valid)),/shape/);
 assert.throws(()=>validateProceduralOneillPositions(valid.subarray(0,-1)),/shape/);
 assert.throws(()=>validateProceduralOneillPositions(mutate(v=>v[0]=NaN)),/extent/);
 assert.throws(()=>validateProceduralOneillPositions(mutate(v=>v[1]=5000)),/radius/);
 assert.throws(()=>validateProceduralOneillPositions(mutate(v=>v[11648*9+2]=0)),/endcap plane/);
 assert.throws(()=>validateProceduralOneillPositions(mutate(v=>v[12096*9+2]=1000)),/relief bounds/);
 assert.throws(()=>validateProceduralOneillPositions(mutate(v=>v.set(v.subarray(0,3),3))),/degenerate/);
});

}

{
const src=source('quest-entry.html').toString('utf8');
const take=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i+1);assert.ok(i>=0&&j>i);return src.slice(i,j)};
const funcs=take('    function canDrawPreview() {','    }')+'    }\n'+take('    function observeGateExteriorSettlement(','    function discardDeckRenderer(')+take('    function stopPreviewFrame() {','    function suspendLostPreview() {')+take('    function animatePreview(time) {',"    document.addEventListener('visibilitychange'");
function fixture(settleState='ready'){
 let finish,fail,state='loading',seq=0;const owner={settled:new Promise((r,j)=>{finish=r;fail=j}),getState:()=>state},renderer={},frames=new Map(),cube={id:'cube',sleeping:true,position:[0,1,0]},fps=[];
 const ctx={previewGeneration:1,previewGateExterior:owner,previewRenderer:renderer,previewReady:true,previewContextLost:false,previewPageHidden:false,document:{hidden:false,getElementById:()=>({})},immersiveActive:false,workspaceEntry:{isBusy:()=>false},previewFrame:null,previewTime:null,previewControls:{cancel(){}},refreshPreviewControls(){},livingWorld:null,freightDemo:null,cubeScene:{advance:()=>[cube],checkpoint(){}},selectedCube:()=>({getState:()=>cube}),previewFrameRateMeter:{reset(){fps.push('reset')},read(){fps.push('read');return 90},observe(t,d){fps.push(['observe',t,d])}},frameRateDiagnostic:{clear(...a){fps.push(a)}},requestAnimationFrame(f){frames.set(++seq,f);return seq},cancelAnimationFrame(i){frames.delete(i)},draws:[],status:[],showGateExterior(s){ctx.status.push(s)},drawPreview(){ctx.draws.push(owner.getState());return true}};
 vm.createContext(ctx);vm.runInContext(funcs+'\nobserveGateExteriorSettlement(previewGateExterior,previewRenderer);',ctx);
 return {ctx,owner,renderer,fps,frames,scheduled:()=>seq,play:()=>vm.runInContext('playPreview()',ctx),stop:()=>vm.runInContext('stopPreviewFrame()',ctx),frame:()=>{const e=frames.entries().next().value;assert.ok(e);frames.delete(e[0]);e[1](100)},finish:async(reject=false)=>{state=settleState;(reject?fail:finish)();await new Promise(r=>setImmediate(r));}};
}
test('settled resting success and unavailable paths each redraw exactly once',async()=>{
 for(const state of ['ready','unavailable']){const f=fixture(state);assert.deepEqual(f.ctx.draws,[]);await f.finish();assert.deepEqual(f.ctx.draws,[state]);await f.finish();assert.deepEqual(f.ctx.draws,[state]);assert.equal(f.scheduled(),0);}
 const f=fixture('unavailable');await f.finish(true);assert.deepEqual(f.ctx.draws,['unavailable']);
});
test('same owner survives actual playPreview RAF generation changes, including hide/restore, and settles once while resting',async()=>{
 for(const state of ['ready','unavailable'])for(const hidden of [false,true]){
  const f=fixture(state);
  if(hidden){f.ctx.document.hidden=true;f.stop();f.ctx.document.hidden=false;}
  f.play();f.play();f.frame();
  assert.equal(f.ctx.previewGateExterior,f.owner);assert.equal(f.ctx.previewRenderer,f.renderer);assert.ok(f.ctx.previewGeneration>1);
  assert.deepEqual(f.ctx.draws,['loading']);assert.equal(f.ctx.previewFrame,null);assert.equal(f.frames.size,0);
  const beforeFPS=JSON.stringify(f.fps),beforeRAF=f.scheduled();await f.finish();
  assert.deepEqual(f.ctx.draws,['loading',state]);assert.equal(f.scheduled(),beforeRAF);assert.equal(JSON.stringify(f.fps),beforeFPS);
  await f.finish();assert.deepEqual(f.ctx.draws,['loading',state]);
 }
});
test('current queued frame observes settled state without duplicate draw or RAF',async()=>{
 const f=fixture();f.play();await f.finish();assert.deepEqual(f.ctx.draws,[]);assert.equal(f.scheduled(),1);
 f.frame();assert.deepEqual(f.ctx.draws,['ready']);assert.equal(f.scheduled(),1);assert.equal(f.frames.size,0);
});
test('old owner, old renderer, pagehide, XR, busy, context loss, hidden and existing RAF suppress stale or redundant redraw',async()=>{
 for(const mutate of [f=>f.ctx.previewGateExterior={},f=>f.ctx.previewRenderer={},f=>f.ctx.previewPageHidden=true,f=>f.ctx.immersiveActive=true,f=>f.ctx.workspaceEntry={isBusy:()=>true},f=>f.ctx.previewContextLost=true,f=>f.ctx.document.hidden=true,f=>f.ctx.previewReady=false,f=>f.ctx.previewFrame=5]){
  const f=fixture();mutate(f);await f.finish();assert.deepEqual(f.ctx.draws,[]);assert.equal(f.scheduled(),0);
 }
 const f=fixture('disposed');await f.finish();assert.deepEqual(f.ctx.draws,[]);
});
test('unexpected synchronous drawing failure reports unavailable without retry',async()=>{const f=fixture();f.ctx.drawPreview=()=>{f.ctx.draws.push('attempt');throw Error('draw')};await f.finish();assert.deepEqual(f.ctx.draws,['attempt']);assert.deepEqual(f.ctx.status,['unavailable']);assert.equal(f.scheduled(),0);});
}

test('v46 refuses activation after missing any exact habitat core asset, preserving v39, v40, v44 and v45 caches',async()=>{
 const src=source('service-worker.js').toString('utf8'),names=['./gate-exterior-owner.mjs','./gate-exterior-batch.mjs','./oneill-pass-plan.mjs','./procedural-oneill.mjs','./holodeck-room-v1.mjs','./quest-entry.html','./holodeck-baseline-v0.mjs','./companion-static-geometry-v1.mjs'];
 for(const missing of names){
  const listeners={},events=[],prior=new Map([['old-shell','retained-v39']]),prior40=new Map([['old-shell','retained-v40']]),prior44=new Map([['old-shell','retained-v44']]),prior45=new Map([['old-shell','retained-v45']]),stores=new Map([['stephanos-spatial-workspace-v1-preview-camera-v39',prior],['stephanos-spatial-workspace-v1-preview-camera-v40',prior40],['stephanos-spatial-workspace-v1-preview-camera-v44',prior44],['stephanos-spatial-workspace-v1-preview-camera-v45',prior45]]);
  vm.runInNewContext(src,{URL,self:{location:new URL('https://fixture.invalid/apps/spatial-bridge/service-worker.js'),addEventListener:(n,f)=>listeners[n]=f,skipWaiting(){events.push('skip')},clients:{claim(){events.push('claim')}}},
   caches:{keys:async()=>[...stores.keys()],delete:async n=>{events.push(n);return stores.delete(n)},open:async n=>{const candidate=new Map;stores.set(n,candidate);return {addAll:async a=>{for(const x of names)assert.ok(a.includes(x));if(a.includes(missing))throw Error('missing asset');for(const x of a)candidate.set(x,true)},add:async()=>{}}}}});
  let promise;listeners.install({waitUntil:p=>promise=p});await assert.rejects(promise,/missing asset/);
  assert.deepEqual(events,[]);assert.equal(stores.get('stephanos-spatial-workspace-v1-preview-camera-v39'),prior);assert.equal(prior.get('old-shell'),'retained-v39');
  assert.equal(stores.get('stephanos-spatial-workspace-v1-preview-camera-v40'),prior40);assert.equal(prior40.get('old-shell'),'retained-v40');
  assert.equal(stores.get('stephanos-spatial-workspace-v1-preview-camera-v44'),prior44);assert.equal(prior44.get('old-shell'),'retained-v44');
  assert.equal(stores.get('stephanos-spatial-workspace-v1-preview-camera-v45'),prior45);assert.equal(prior45.get('old-shell'),'retained-v45');
   assert.equal(stores.get('stephanos-spatial-workspace-v1-preview-camera-v46').size,0);
 }
 assert.doesNotMatch(src,/\.f32le/);
});

test('canonical four-pane aperture geometry, one world coordinate and no dome substitution',()=>{
 assert.deepEqual(habitatPlanarPanes.map(x=>({...x})),apertureRectangles.map(a=>({name:a.name,axis:a.axis,sign:a.sign,plane:a.plane,centre:a.centre,half:a.half,low:a.low,high:a.high})));
 const e=[0,1.6,-6];assert.equal(habitatPlanarOpening(e,[-100,1.6,-6]),'left');assert.equal(habitatPlanarOpening(e,[100,1.6,-6]),'right');assert.equal(habitatPlanarOpening(e,[0,1.6,-100]),'front');assert.equal(habitatPlanarOpening([0,1.6,16],[0,1.6,100]),'gate');
 assert.equal(habitatPlanarOpening(e,[-9.93,1.6,-6]),null);assert.equal(habitatPlanarOpening([-15,1.6,-6],[-1,1.6,-6]),null);assert.equal(habitatPlanarOpening(e,[-100,1.6,-6+100*6/9.92]),null);assert.equal(habitatPlanarOpening(e,[-100,20,-6]),null);
 assert.equal(habitatPlanarOpening([0,5.5,-6],[0,6383,-6]),null);
 for(const p of [null,[],[0,1,NaN],[0,1,Infinity]])assert.equal(habitatPlanarOpening(e,p),null);
});
test('actual generated true-scale rays from both sides/front/gate and local occlusion',()=>{
 const a=createProceduralOneillGeometry();const mesh=Array.from({length:a.length/9},(_,i)=>Array.from({length:3},(_,j)=>[a[i*9+j*3],a[i*9+j*3+1]-11.2,a[i*9+j*3+2]]));
 const cases=[[[0,1.6,-6],[-1,0,0],'left',250,300],[[0,1.6,-6],[1,0,0],'right',250,310],[[0,1.6,-6],[0,0,-1],'front',12990,13000],[[0,1.6,16],[0,0,1],'gate',12980,13000]];
 for(const [eye,d,name,min,max] of cases){const point=eye.map((v,i)=>v+d[i]*20000);assert.equal(habitatPlanarOpening(eye,point),name);
 let nearest=Infinity;for(const tri of mesh){const t=hitTriangle(eye,d,tri);if(t<nearest)nearest=t;}assert(nearest>=min&&nearest<=max,name+' '+nearest);
 // Synthetic camera plan uses the same forward axis as the ray. Local near-depth furniture/wall wins.
 const plan={eye,near:.05,split:50,far:40000,relativeView:[0,0,-d[0],0,0,0,-d[1],0,0,0,-d[2],0,0,0,0,1]};
 const exterior=rayPlan(plan,d,mesh);assert.equal(exterior.surface,'exterior');assert.equal(exterior.opening,name);assert.equal(rayPlan(plan,d,mesh,2).surface,'local');
 }
});
test('fragment aperture union exactly agrees with independent slab ray model across deterministic eyes/points',()=>{
 let seed=42;const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
 for(let i=0;i<15000;i++){const eye=[-8+16*rnd(),.3+2.6*rnd(),-13+34*rnd()],point=[-500+1000*rnd(),-20+400*rnd(),-14000+28000*rnd()];
  const dir=aim(eye,point),dist=Math.hypot(...point.map((x,i)=>x-eye[i]));
  const expected=apertureRectangles.some(a=>{if(a.sign*dir[a.axis]<=0)return false;return [a.plane-.04,a.plane+.04].every(x=>{const t=(x-eye[a.axis])/dir[a.axis],lat=eye[a.axis===0?2:0]+t*dir[a.axis===0?2:0],y=eye[1]+t*dir[1];return t>0&&t<dist&&Math.abs(lat-a.centre)<=a.half&&y>=a.low&&y<=a.high})});
  assert.equal(!!habitatPlanarOpening(eye,point),expected);
 }
});

test('normal desktop and immersive shared owner never substitutes a miniature',()=>{
 const room=source('holodeck-room-v1.mjs').toString('utf8'),entry=source('quest-entry.html').toString('utf8'),baseline=source('holodeck-baseline-v0.mjs').toString('utf8');
 assert(room.includes("const sideCylinder=gateRoomPreview===true?[]:"));
 assert(room.includes("previewOnly||worldMode||unifiedMode,false);"));
 assert(room.includes("gateRoomPreview===true?'unavailable':'legacy-miniature-no-true-scale'"));
 assert.equal((room.match(/renderViewportScene\(/g)||[]).length,1);
 assert(entry.includes("gateRoomPreview:true,manufacturingUnifiedSourcePreview:!!livingWorld,gateExterior:owner"));
 assert(entry.includes("gateRoomPreview: true,spatialDecks:true,gateExteriorEnabled:true"));
 assert(baseline.includes("gateExterior:gateExteriorOwner"));
});
