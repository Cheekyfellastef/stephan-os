import assert from 'node:assert/strict';
import {createHolodeckRoomGeometry as make,createHolodeckRoomRenderer} from '../holodeck-room-v1.mjs';
import {resolveHolodeckMultiRegionMovement as move} from '../holodeck-multi-region-collision-v1.mjs';
const base=make({gateRoomPreview:true}), off=make(), ignored=make({livingDeckVisualPreview:true}), on=make({gateRoomPreview:true,livingDeckVisualPreview:true});
const buffers=['positions','colors','solidPositions','solidColors','normals','emissions','texCoords'];
for(const k of buffers){assert.deepEqual(off[k],ignored[k]);assert.ok(on[k].every(Number.isFinite));}
assert.deepEqual(base.obstacles,on.obstacles);
assert.deepEqual(base.keyboardRanges,on.keyboardRanges);
assert.deepEqual(base.furnitureRanges,on.furnitureRanges);
assert.ok(on.solidVertexCount>base.solidVertexCount);
assert.ok(on.vertexCount>base.vertexCount);
assert.equal(on.solidColors.length,on.solidVertexCount*3);
assert.equal(on.normals.length,on.solidVertexCount*3);
assert.equal(on.emissions.length,on.solidVertexCount);
assert.equal(on.texCoords.length,on.solidVertexCount*2);
const eps=1e-5, s=on.solidPositions;
const within=(j,axis,lo,hi)=>[s[j+axis],s[j+axis+3],s[j+axis+6]].every(n=>n>=lo-eps&&n<=hi+eps);
let bridge=0, lintel=0,barrier=0,planeThroughOpening=0;
for(let j=0;j<s.length;j+=9){
 if(within(j,0,1.3,1.4)&&within(j,1,0,0)&&within(j,2,3.4,4.6))bridge++;
 if(within(j,0,1.3,1.3)){
   if(within(j,1,2.25,3)&&within(j,2,3.4,4.6))lintel++;
   if(within(j,1,0,3)&&within(j,2,4.6,6.45))barrier++;
   if(within(j,1,0,3)&&Math.min(s[j+2],s[j+5],s[j+8])<3.5&&Math.max(s[j+2],s[j+5],s[j+8])>4.5&&Math.min(s[j+1],s[j+4],s[j+7])<2.0)planeThroughOpening++;
 }
}
assert.equal(bridge,2);assert.equal(lintel,2);assert.equal(barrier,2);assert.equal(planeThroughOpening,0);
let p={x:0,z:2.55};for(let i=0;i<23;i++){const d=move(p,{x:0,z:.2});p={x:p.x+d.x,z:p.z+d.z};}assert.ok(p.z>6.45&&p.x===0);
const calls=[],methods={},numerics={};let n=100;
const gl=new Proxy({drawingBufferWidth:640,drawingBufferHeight:480},{get(o,k){if(k in o)return o[k];if(/^[A-Z_0-9]+$/.test(k))return numerics[k]??=n++;return methods[k]??=((...args)=>{calls.push([k,...args]);if(k==='getAttribLocation')return n++;if(k.startsWith('get')||k.startsWith('create'))return {};});}});
const renderer=createHolodeckRoomRenderer({gl,gateRoomPreview:true,livingDeckVisualPreview:true});
assert.throws(()=>renderer.drawFrame(new Proxy({},{get(){throw new Error('XR frame touched')}})),/restricted to static preview/);
renderer.drawPreview();renderer.dispose();
assert.ok(calls.some(([k,mode,first,count])=>k==='drawArrays'&&mode===gl.TRIANGLES&&first===0&&count===on.solidVertexCount));
assert.ok(calls.some(([k,mode,first,count])=>k==='drawArrays'&&mode===gl.LINES&&first===0&&count===on.vertexCount));
console.log(JSON.stringify({baseSolidVertices:base.solidVertexCount,previewSolidVertices:on.solidVertexCount,addedLineVertices:on.vertexCount-base.vertexCount,bridge,lintel,closedNeighbourTriangles:barrier,existingGate:p,rendererMockDrawCalls:calls.filter(([k])=>k==='drawArrays').length,xrFrameTouched:false}));
import {appendGateRoomToHolodeckGeometry} from '../gate-room-geometry-v1.mjs';
const data=(preview)=>appendGateRoomToHolodeckGeometry({solidPositions:[],solidColors:[],normals:[],emissions:[],texCoords:[]},'idle',preview).solidPositions;
function crossesXZ(s,y,x,z){
 for(let j=0;j<s.length;j+=9){
  if([s[j+1],s[j+4],s[j+7]].some(v=>Math.abs(v-y)>1e-4))continue;
  const d=(a,b)=>(s[j+b]-s[j+a])*(z-s[j+a+2])-(s[j+b+2]-s[j+a+2])*(x-s[j+a]);
  const q=[d(0,3),d(3,6),d(6,0)];
  if(q.every(v=>v>1e-6)||q.every(v=>v< -1e-6))return true;
 }
 return false;
}
for(const y of [-.01,3.39]){
 assert.ok(crossesXZ(data(false),y,-3.05,12.2));
 assert.ok(!crossesXZ(data(true),y,-3.05,12.2));
 assert.ok(!crossesXZ(s,y,-3.05,12.2));
 assert.ok(crossesXZ(s,y,-5.1,12.2));
}
assert.ok(!crossesXZ(s,4.2,-3.05,12.2)&&crossesXZ(s,4.2,-5.1,12.2));
assert.ok(crossesXZ(s,4.2,-3.05,10.85)&&!crossesXZ(s,4.2,-3.05,14.45));
assert.ok(crossesXZ(s,0,-3.05,12.2)); // visible parked car, not underside walking floor
const boxMesh=(x0,y0,z0,x1,y1,z1)=>{let n=0;for(let j=0;j<s.length;j+=9)if(within(j,0,x0,x1)&&within(j,1,y0,y1)&&within(j,2,z0,z1))n++;return n;};
assert.ok(boxMesh(-4.8,4.2,10.97,-4.625,5.3,11.05)>=12);
assert.ok(boxMesh(-4.88,4.2,10.97,-4.80,5.3,14.57)>=12); // real upper shaft rail
assert.ok(boxMesh(-4.625,4.2,10.89,-1.525,5.3,10.97)>=12); // upper landing barrier
assert.ok(boxMesh(-4.625,0,10.89,-1.525,1.1,10.97)>=12); // lower landing barrier
assert.ok(boxMesh(2,0,3.4,2.28,.175,4.6)>=12); // lower first actual tread
assert.ok(boxMesh(2,.175,3.4,2.28,1.275,3.48)>=12); // adjacent authored rail
console.log(JSON.stringify({meshWitness:'upper hole / Gate ceiling and floor holes / retained neighbours / static car / barriers / first tread and flight rail all found at expected plane'}));
assert.ok(!off.domeGlass);
const glass=on.domeGlass,panels=glass.solidPositions.length/9;
assert.equal(panels,624);assert.equal(glass.texCoords.length,panels*6);
assert.ok(glass.normals.every(Number.isFinite));
const canopyCall=calls.findIndex(([k])=>k==='drawElements');
assert.ok(canopyCall>calls.findIndex(([k,mode,,n])=>k==='drawArrays'&&mode===gl.TRIANGLES&&n===on.solidVertexCount));
assert.deepEqual(calls[canopyCall],['drawElements',gl.TRIANGLES,panels*3,gl.UNSIGNED_SHORT,0]);
const up=calls.slice(0,canopyCall).findLast(([k,target])=>k==='bufferData'&&target===gl.ELEMENT_ARRAY_BUFFER);
assert.ok(up[2] instanceof Uint16Array&&new Set(up[2]).size===panels*3);
assert.deepEqual(calls.slice(0,canopyCall).findLast(([k])=>k==='depthMask'),['depthMask',false]);
assert.deepEqual(calls.slice(canopyCall+1).find(([k])=>k==='depthMask'),['depthMask',true]);
assert.ok(calls.slice(0,canopyCall).some(([k,,n])=>k==='uniform1f'&&n===2));
assert.ok(!calls.slice(calls.indexOf(up),canopyCall).some(([k,mode])=>k==='disable'&&mode===gl.DEPTH_TEST));
const indexA=Array.from(up[2]);
const renderer2=createHolodeckRoomRenderer({gl,gateRoomPreview:true,livingDeckVisualPreview:true});
renderer2.drawPreview({eye:[0,7,23],target:[0,8,-14]});renderer2.dispose();
const indexB=Array.from(calls.findLast(([k,target])=>k==='bufferData'&&target===gl.ELEMENT_ARRAY_BUFFER)[2]);
assert.notDeepEqual(indexA,indexB);
console.log(JSON.stringify({tintedCanopyTriangles:panels,indicesReorderedFromChangedView:true,drawAfterOpaque:true,depthTestRetained:true,depthWriteDisabledThenRestored:true,scope:'mock GL; no pixels, glass optical simulation, atmosphere or external backdrop proof'}));
