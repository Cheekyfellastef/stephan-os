import test from 'node:test';
import assert from 'node:assert/strict';
import {createHolodeckRoomGeometry,createHolodeckRoomRenderer,CONSOLE_PBR_MATERIALS} from '../apps/spatial-bridge/holodeck-room-v1.mjs';
import {HOLODECK_CONSOLE_SUPPORTS} from '../apps/spatial-bridge/holodeck-layout-v1.mjs';

test('only authored metal and ceramic console supports carry explicit PBR material classes',()=>{
 for(const opts of [{},{gateRoomPreview:true},{gateRoomPreview:true,livingDeckWorld:true}]){
  const g=createHolodeckRoomGeometry(opts),expected=new Uint8Array(g.solidVertexCount);
  assert.deepEqual(g.consolePbrRanges.map(r=>r.material),HOLODECK_CONSOLE_SUPPORTS.map(p=>p.material));
  assert.equal(g.consolePbrRanges.length,4);assert.ok(g.materialClasses instanceof Uint8Array);
  for(const r of g.consolePbrRanges){assert.equal(r.end-r.start,36);assert.equal(r.id,CONSOLE_PBR_MATERIALS[r.material].id);expected.fill(r.id,r.start,r.end);assert.ok(g.emissions.slice(r.start,r.end).every(x=>x===0));}
  assert.deepEqual(g.materialClasses,expected);
  assert.equal(expected.filter(x=>x===1).length,72);assert.equal(expected.filter(x=>x===2).length,72);
 }
});

function fixture(){
 let n=0,bound,classEnabled=false,classValue=0;const calls=[],shaders=[],draws=[],uploads=[];
 const gl=new Proxy({drawingBufferWidth:800,drawingBufferHeight:400,
  createBuffer(){return {id:++n};},createProgram:()=>({}),createShader:()=>({}),
  getShaderParameter:()=>true,getProgramParameter:()=>true,getAttribLocation:(_,k)=>k,getUniformLocation:(_,k)=>k,
  shaderSource:(_,s)=>shaders.push(s),bindBuffer:(_,b)=>{bound=b;},
  bufferData:(_,data,usage)=>uploads.push({bound,data,usage}),
  enableVertexAttribArray:a=>{if(a==='aMaterialClass')classEnabled=true;},
  disableVertexAttribArray:a=>{if(a==='aMaterialClass')classEnabled=false;},
  vertexAttrib1f:(a,v)=>{if(a==='aMaterialClass')classValue=v;},
  vertexAttribPointer:(a,size,type,norm)=>{if(a==='aMaterialClass')calls.push({bound,size,type,norm});},
  uniform3f:(a,...v)=>{if(a==='uEyePosition')calls.push({eye:v});},
  drawArrays:(primitive,first,count)=>draws.push({primitive,first,count,classEnabled,classValue}),
  drawElements:(primitive,count)=>draws.push({primitive,count,classEnabled,classValue}),
  },{get(t,k){return k in t?t[k]:typeof k==='string'&&k===k.toUpperCase()?k:()=>{};}});
 return {gl,calls,shaders,draws,uploads,count:()=>n};
}

test('actual normal renderer uploads one static byte class buffer and resets unclassified draws in both eye passes',()=>{
 const f=fixture(),r=createHolodeckRoomRenderer({gl:f.gl,gateRoomPreview:true});
 const typed=f.uploads.filter(u=>u.data instanceof Uint8Array);assert.equal(typed.length,1);
 assert.equal(typed[0].usage,f.gl.STATIC_DRAW);assert.deepEqual(typed[0].data,r.geometry.materialClasses);
 const fragment=f.shaders.find(s=>s.includes('vec3 consolePbrLight'));
 assert.ok(fragment);assert.match(fragment,/float roughness=vMaterialClass<1\.5\?0\.42:0\.68/);assert.match(fragment,/float metalness=vMaterialClass<1\.5\?0\.88:0\.00/);
 assert.match(fragment,/vec3 F0=mix\(vec3\(\.04\),base,metalness\)/);assert.match(fragment,/vec3 diffuse=\(1\.0-F\)\*\(1\.0-metalness\)\*base\/3\.14159265/);
 assert.match(fragment,/float D=a2\/max\(\.00006104,3\.14159265\*z\*z\)/);
 assert.ok(fragment.indexOf('if (uUseTexture')<fragment.indexOf('if(vMaterialClass>.5)'));assert.ok(fragment.indexOf('if (uGlass>0.5)')<fragment.indexOf('if(vMaterialClass>.5)'));
 const m=x=>new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,x,-1.2,0,1]);
 const pose={views:[-.032,.032].map((v,i)=>({eye:i,projectionMatrix:m(0),transform:{inverse:{matrix:m(v)}}}))};
 const frame={session:{renderState:{baseLayer:{framebuffer:{},getViewport:v=>({x:v.eye*400,y:0,width:400,height:400})}}}};
 const handles=f.count(),initialUploads=f.uploads.length;
 assert.deepEqual(r.drawFrame(frame,{}, {pose,navigation:{x:0,y:0,z:0,yaw:0}}),{poseAvailable:true,viewCount:2});
 assert.deepEqual(r.drawFrame(frame,{}, {pose,navigation:{x:0,y:0,z:0,yaw:0}}),{poseAvailable:true,viewCount:2});
 assert.equal(f.count(),handles);assert.equal(f.uploads.filter(u=>u.bound===typed[0].bound).length,1);
 assert.ok(f.uploads.length>=initialUploads);
 const classBinds=f.calls.filter(c=>c.bound);assert.equal(classBinds.length,4);
 assert.ok(classBinds.every(b=>b.bound===typed[0].bound&&b.size===1&&b.type===f.gl.UNSIGNED_BYTE&&b.norm===false));
 assert.equal(f.draws.filter(d=>d.classEnabled).length,4);assert.ok(f.draws.filter(d=>d.classEnabled).every(d=>d.count===r.geometry.solidVertexCount));
 assert.ok(f.draws.filter(d=>!d.classEnabled).every(d=>d.classValue===0));
 const eyes=f.calls.filter(c=>c.eye);assert.ok(eyes.length>=4);assert.ok(Math.abs(eyes[0].eye[0]-eyes[1].eye[0]-.064)<1e-5);
 r.dispose();
});

test('direct microfacet reference has roughness-dependent peak, zero ideal-metal diffuse, and finite view-dependent response',()=>{
 // Independent scalar reference for retained direct GGX / Smith / Schlick;
 // source shader compilation is checked only via mocked GL above.
 function direct({base=.6,r,metal,nl,nv,nh,vh}){
  const a=r*r,a2=a*a,z=nh*nh*(a2-1)+1;
  const D=a2/Math.max(.00006104,Math.PI*z*z);
  const G=4*nl*nv/((nl+Math.sqrt(a2+(1-a2)*nl*nl))*(nv+Math.sqrt(a2+(1-a2)*nv*nv)));
  const F0=.04*(1-metal)+base*metal,F=F0+(1-F0)*(1-vh)**5;
  const diffuse=(1-F)*(1-metal)*base/Math.PI;
  const specular=F*D*G/Math.max(.00006104,4*nl*nv);
  return {diffuse,specular,light:(diffuse+specular)*nl};
 }
 const smooth=direct({r:.42,metal:.88,nl:1,nv:1,nh:1,vh:1}),rough=direct({r:.68,metal:.88,nl:1,nv:1,nh:1,vh:1});
 assert.ok(smooth.specular>rough.specular*5);
 const metal=direct({r:.42,metal:1,nl:1,nv:1,nh:1,vh:1});assert.equal(metal.diffuse,0);
 const offAxis=direct({r:.42,metal:.88,nl:.7,nv:.8,nh:.72,vh:.85});assert.ok(offAxis.specular<smooth.specular);
 for(const x of [smooth,rough,metal,offAxis])assert.ok(Object.values(x).every(v=>Number.isFinite(v)&&v>=0));
});
