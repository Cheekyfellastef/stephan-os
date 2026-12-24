import test from 'node:test';
import assert from 'node:assert/strict';
import { sampleControllerVisualHands, trackedPose } from '../apps/spatial-bridge/holodeck-cube-interaction-v1.mjs';
import { createControllerVisualHandGeometry,createHolodeckRoomRenderer } from '../apps/spatial-bridge/holodeck-room-v1.mjs';
import { HOLODECK_CUBES } from '../apps/spatial-bridge/holodeck-layout-v1.mjs';

const valid=(position={x:0,y:1,z:-2},orientation={x:0,y:0,z:0,w:1})=>({transform:{position,orientation}});
function source(handedness,grip=false){return {handedness,targetRayMode:'tracked-pointer',gripSpace:{},gamepad:{mapping:'xr-standard',connected:true,buttons:[{}, {pressed:grip}]}};}
test('visual pose is the actual controller grip transform and existing squeeze state, with invalid tracking hidden immediately',()=>{
  const L=source('left'),R=source('right',true),unknown=source('none'),xbox=source('right');xbox.gamepad.mapping='standard';
  const positions=new Map([[L.gripSpace,valid({x:-.2,y:1,z:-2})],[R.gripSpace,valid({x:.2,y:1,z:-2})]]);
  const frame={session:{inputSources:[L,R,unknown,xbox]},getPose:space=>positions.get(space)};
  const navigation={x:3,y:.2,z:2,yaw:Math.PI/2},pose=valid();
  const sample=()=>sampleControllerVisualHands({frame,referenceSpace:{},navigation,visible:true,pose});
  const hands=sample();
  assert.deepEqual(hands.map(h=>[h.side,h.grip]),[['left',false],['right',true]]);
  assert.deepEqual(hands[0].position,trackedPose(positions.get(L.gripSpace),navigation).position);
  assert.deepEqual(hands[1].orientation,trackedPose(positions.get(R.gripSpace),navigation).orientation);
  positions.set(R.gripSpace,{...valid(),emulatedPosition:true});assert.deepEqual(sample().map(h=>h.side),['left']);
  positions.set(L.gripSpace,valid({x:0,y:1,z:-2},{x:0,y:0,z:0,w:0}));assert.deepEqual(sample(),[]);
  positions.set(L.gripSpace,valid());positions.set(R.gripSpace,valid());assert.equal(sample().length,2);
  frame.session.inputSources=[L];assert.equal(sample().length,1);
  assert.deepEqual(sampleControllerVisualHands({frame,navigation,visible:false,pose}),[]);
  assert.deepEqual(sampleControllerVisualHands({frame,navigation,visible:true,pose:null}),[]);
  frame.session.inputSources=[xbox];assert.deepEqual(sample(),[]);
});

test('two distinct mirrored human-scale rounded hand meshes use matching opaque bare-skin topology; authored grip curls fingers',()=>{
  const L=createControllerVisualHandGeometry('left',false),R=createControllerVisualHandGeometry('right',false),G=createControllerVisualHandGeometry('left',true);
  const n=L.solidPositions.length;
  for(const mesh of [L,R,G]){
    assert.equal(mesh.solidPositions.length,n);assert.equal(mesh.normals.length,n);assert.equal(mesh.solidColors.length,n);assert.equal(mesh.emissions.length,n/3);
    assert.ok(Object.values(mesh).every(a=>a.every(Number.isFinite)));assert.ok(mesh.emissions.every(v=>v===0));
    for(let i=0;i<n;i+=3)assert.ok(Math.abs(Math.hypot(...mesh.normals.slice(i,i+3))-1)<1e-5);
    assert.ok(mesh.solidColors[0]>mesh.solidColors[1]&&mesh.solidColors[1]>mesh.solidColors[2]);
  }
  const extent=(mesh,axis)=>{const p=Array.from(mesh.solidPositions).filter((_v,i)=>i%3===axis);return [Math.min(...p),Math.max(...p)];};
  const l=extent(L,0),r=extent(R,0);assert.ok(Math.abs(l[0]+r[1])<1e-5&&Math.abs(l[1]+r[0])<1e-5);
  assert.ok(extent(L,2)[1]-extent(L,2)[0]<.23);
  assert.ok(extent(G,2)[0]>extent(L,2)[0]+.035);
  assert.ok(extent(G,1)[1]<0,'closed hand does not include the cube central viewing plane in its proxy pose');
});

test('actual stereo renderer writes one shared opaque hand batch ahead of transparent cube, reuses buffers, hides on loss',()=>{
  let bound,positionBuffer,viewport,depth=true,glass=0,allocations=0;
  const writes=new Map(),draws=[],uploads=[];
  const gl=new Proxy({drawingBufferWidth:800,drawingBufferHeight:400,
    createBuffer(){allocations++;return {};},bindBuffer(_target,h){bound=h;},
    bufferData(_target,data){writes.set(bound,Float32Array.from(data));},
    bufferSubData(_target,_offset,data){const before=writes.get(bound);assert.equal(before.length,data.length);writes.set(bound,Float32Array.from(data));uploads.push(bound);},
    getShaderParameter:()=>true,getProgramParameter:()=>true,getAttribLocation:(_p,n)=>n,getUniformLocation:(_p,n)=>n,
    vertexAttribPointer(loc){if(loc==='aPosition')positionBuffer=bound;},viewport(...args){viewport=args;},
    depthMask(v){depth=v;},uniform1f(loc,v){if(loc==='uCubeGlass')glass=v;},
    drawArrays(primitive,first,count){draws.push({viewport,primitive,first,count,buffer:positionBuffer,data:writes.get(positionBuffer),depth,glass});}
  },{get(t,k){return k in t?t[k]:/^[A-Z_0-9]+$/.test(String(k))?String(k):()=>({});}});
  const renderer=createHolodeckRoomRenderer({gl,gateRoomPreview:true});
  const matrix=(x=0)=>new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,x,-1.7,-12,1]);
  const views=[-.032,.032].map((x,eye)=>({eye,projectionMatrix:matrix(),transform:{inverse:{matrix:matrix(x)}}}));
  const frame={session:{renderState:{baseLayer:{framebuffer:{},getViewport:v=>({x:v.eye*400,y:0,width:400,height:400})}}}};
  const cube={...HOLODECK_CUBES.find(c=>c.id==='large'),position:[.28,1.25,-2.2],orientation:[0,0,0,1]};
  const hands=[{side:'left',position:[.28,1.25,-2.1145],orientation:[0,0,0,1],grip:true},{side:'right',position:[.46,1.25,-2.1],orientation:[0,0,0,1],grip:false}];
  const count=createControllerVisualHandGeometry('left').solidPositions.length/3;
  const draw=handList=>{draws.length=uploads.length=0;renderer.drawFrame(frame,{}, {pose:{views},cube:{cubes:[cube],frameRateSample:90},hands:handList});};
  draw(hands);
  const stereo=draws.filter(d=>d.count===count*2&&d.primitive==='TRIANGLES');
  assert.equal(stereo.length,2);assert.equal(stereo[0].buffer,stereo[1].buffer);assert.ok(stereo.every(d=>d.depth));
  assert.deepEqual(stereo.map(d=>d.viewport),[[0,0,400,400],[400,0,400,400]]);
  assert.equal(uploads.length,2,'only one position + normal update for both eyes');
  for(const eye of stereo){
    const i=draws.indexOf(eye);assert.ok(draws.slice(i+1).some(d=>d.viewport===eye.viewport&&d.count===36&&!d.depth),'opaque virtual hand precedes translucent physical cube in same eye');
  }
  const allocated=allocations;
  draw([hands[0]]);assert.equal(allocations,allocated);assert.equal(draws.filter(d=>d.count===count&&d.primitive==='TRIANGLES').length,2);
  draw([]);assert.equal(allocations,allocated);assert.equal(uploads.length,0);assert.ok(!draws.some(d=>d.buffer===stereo[0].buffer));
  renderer.dispose();
});

test('left and right authored open and squeeze meshes are exact mirrored vertex/normal multisets at one micrometre',()=>{
  const key=values=>values.map(v=>Math.round(v*1e6)).join(',');
  const multiset=(mesh,reflect)=>{
    const result=[];
    for(let i=0;i<mesh.solidPositions.length;i+=3){
      const p=Array.from(mesh.solidPositions.slice(i,i+3)),n=Array.from(mesh.normals.slice(i,i+3));
      if(reflect){p[0]*=-1;n[0]*=-1;}
      result.push(key([...p,...n,...mesh.solidColors.slice(i,i+3)]));
    }
    return result.sort();
  };
  for(const grip of [false,true]){
    const L=createControllerVisualHandGeometry('left',grip),R=createControllerVisualHandGeometry('right',grip);
    assert.deepEqual(multiset(L,true),multiset(R,false),'mirrored anatomy and outward shading');
    // Each rounded component is 48 triangles, with a symmetric centre. Check
    // outwardness independently of the handedness reflection and cross test.
    for(const mesh of [L,R])for(let start=0;start<mesh.solidPositions.length;start+=48*9){
      const p=mesh.solidPositions,center=[0,0,0];
      for(let k=start;k<start+48*9;k+=3)for(let j=0;j<3;j++)center[j]+=p[k+j]/(48*3);
      for(let k=start;k<start+48*9;k+=9){
        const direction=center.map((v,j)=>(p[k+j]+p[k+3+j]+p[k+6+j])/3-v);
        assert.ok(direction.reduce((a,v,j)=>a+v*mesh.normals[k+j],0)>0,'component triangle faces outward');
      }
    }
    for(const mesh of [L,R])for(let i=0;i<mesh.solidPositions.length;i+=9){
      const p=mesh.solidPositions;
      const u=[p[i+3]-p[i],p[i+4]-p[i+1],p[i+5]-p[i+2]],v=[p[i+6]-p[i],p[i+7]-p[i+1],p[i+8]-p[i+2]];
      const cross=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],area=Math.hypot(...cross);
      assert.ok(area>1e-10,'nondegenerate triangle');
      assert.ok(cross.every((x,j)=>Math.abs(x/area-mesh.normals[i+j])<1e-5),'normal follows actual triangle winding');
    }
  }
});
