import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFrameRateCubeMeter, frameRateCubeSegments, createHolodeckCubeGeometry, createHolodeckRoomRenderer } from '../apps/spatial-bridge/holodeck-room-v1.mjs';
import { HOLODECK_CUBES, HOLODECK_TABLE_SURFACE } from '../apps/spatial-bridge/holodeck-layout-v1.mjs';
import { add3, rotate3 } from '../apps/spatial-bridge/holodeck-cube-physics-v1.mjs';

test('recent successful callback cadence is measured, never invented',()=>{
  for(const hz of [60,72,80,90,120]){
    const meter=createFrameRateCubeMeter();
    assert.equal(meter.read(0),null);
    for(let i=0;i<Math.ceil(hz/2);i++)meter.observe(i*1000/hz,true);
    const end=(Math.ceil(hz/2)-1)*1000/hz;
    assert.equal(meter.read(end),hz);
    assert.equal(meter.read(end+251),null);
    meter.observe(end+251,false);
    assert.equal(meter.read(end+251),null);
    meter.observe(end+300,true);
    assert.equal(meter.read(end+300),null);
    meter.observe(end+300,true);
    assert.equal(meter.read(end+300),null);
    meter.reset();assert.equal(meter.read(end+300),null);
  }
});

test('the original large cube default placement remains on its table and display is inside it',()=>{
  const large=HOLODECK_CUBES.find(c=>c.id==='large');
  assert.equal(large.size,.114);
  assert.ok(Math.abs(large.center[1]-large.size/2-HOLODECK_TABLE_SURFACE.top)<.001);
  for(const fps of [null,30,60,90,120,999,1000,NaN]){
    const segments=frameRateCubeSegments(fps,large.size);
    assert.ok(segments.length>=15&&segments.length<=34);
    for(const [a,b] of segments){
      assert.ok([...a,...b].every(n=>Number.isFinite(n)&&Math.abs(n)<large.size/2));
      assert.ok(Math.hypot(...a.map((n,i)=>n-b[i]))>0);
    }
  }
});

test('frame-rate line geometry follows the original grabbed cube quaternion and leaves solids and smaller cube unchanged',()=>{
  for(const orientation of [[0,0,0,1],[0,Math.SQRT1_2,0,Math.SQRT1_2],[Math.SQRT1_2,0,0,Math.SQRT1_2]]){
    const state={...HOLODECK_CUBES[1],position:[.28,1.25,-2.2],orientation};
    const empty=createHolodeckCubeGeometry({...state,id:'non-matching'});
    for(const fps of [null,60,90,120]){
      const g=createHolodeckCubeGeometry({...state,frameRateSample:fps});
      assert.equal(g.solidVertexCount,36);
      assert.deepEqual(g.solidPositions,empty.solidPositions);
      assert.deepEqual(g.normals,empty.normals);
      assert.deepEqual(g.positions.slice(0,empty.positions.length),empty.positions);
      const expected=frameRateCubeSegments(fps,state.size).flatMap(pair=>pair.flatMap(p=>add3(state.position,rotate3(p,orientation))));
      assert.deepEqual(g.positions.slice(empty.positions.length),new Float32Array(expected));
    }
  }
  const small={...HOLODECK_CUBES[0],position:HOLODECK_CUBES[0].center};
  assert.deepEqual(createHolodeckCubeGeometry({...small,frameRateSample:90}),createHolodeckCubeGeometry(small));
});

test('normal desktop and XR paths share the geometry without new frame scheduling or persistence',()=>{
  const room=readFileSync(new URL('../apps/spatial-bridge/holodeck-room-v1.mjs',import.meta.url),'utf8');
  const entry=readFileSync(new URL('../apps/spatial-bridge/quest-entry.html',import.meta.url),'utf8');
  const xr=readFileSync(new URL('../apps/spatial-bridge/holodeck-baseline-v0.mjs',import.meta.url),'utf8');
  assert.match(room,/frameRateSample:state\?\.frameRateSample/);
  assert.match(room,/g\.groups=states\.map\(\(cube,i\)=>\(\{position:cube\.position,first:i\*36,count:36\}\)\)/);
  assert.match(entry,/Frame Rate Cube · 11.4 cm/);
  assert.match(entry,/frameRateSample:continues\?previewFrameRateMeter\.read\(time\):null/);
  assert.match(entry,/previewFrameRateMeter\.observe\(time,drew&&continues\)/);
  assert.match(entry,/if \(canDrawPreview\(\) && continues\) schedulePreviewFrame\(\)/);
  assert.match(xr,/frameRateMeter\.observe\(time,session\.visibilityState==='visible'&&frameTruth\.poseAvailable===true&&Number\(frameTruth\.viewCount\)>0\)/);
  assert.match(xr,/removeEventListener\?\.\('visibilitychange',frameRateMeter\.reset\)/);
});

test('visible FPS numerals and complete label occupy the actual centre plane of the cube',()=>{
  const size=.114,epsilon=1e-12;
  const bounds=(segments,axis)=>{
    const values=segments.flatMap(s=>s.map(p=>p[axis]));
    return [Math.min(...values),Math.max(...values)];
  };
  for(const fps of [1,2,9,10,11,18,30,60,90,99,100,101,111,120,888,999,null,NaN,1000,-1,0]){
    const segments=frameRateCubeSegments(fps,size),digits=segments.slice(0,-12),label=segments.slice(-12);
    assert.ok(digits.length>0);
    for(const group of [digits,label,segments]){
      const [a,b]=bounds(group,0);
      assert.ok(Math.abs(a+b)<epsilon,'visible horizontal midpoint: '+fps);
    }
    const [bottom,top]=bounds(segments,1);
    assert.ok(Math.abs(bottom+top)<epsilon,'combined vertical midpoint: '+fps);
    assert.deepEqual(bounds(segments,2),[0,0],'all strokes are genuinely on the cube centre plane');
    assert.ok(bounds(label,1)[0]-bounds(digits,1)[1]>=size*.04-epsilon,'label and digits remain separate');
    assert.ok(segments.flat(2).every(v=>Math.abs(v)<size/2));
  }
  for(const fps of [NaN,0,-1,1000,null])assert.deepEqual(frameRateCubeSegments(fps,size),frameRateCubeSegments(null,size));
});

test('actual normal stereo draw uses the same centred rotated stroke buffer for both eyes',()=>{
  let bound,positionBuffer,viewport;
  const writes=new Map(),lineDraws=[];
  const gl=new Proxy({drawingBufferWidth:800,drawingBufferHeight:400,
    createBuffer:()=>({}),bindBuffer(_target,handle){bound=handle;},
    bufferData(_target,data){writes.set(bound,Float32Array.from(data));},
    getShaderParameter:()=>true,getProgramParameter:()=>true,
    getAttribLocation:(_p,name)=>name,getUniformLocation:(_p,name)=>name,
    vertexAttribPointer(location){if(location==='aPosition')positionBuffer=bound;},
    viewport(...args){viewport=args;},
    drawArrays(primitive,_first,count){if(primitive==='LINES')lineDraws.push({viewport,buffer:positionBuffer,data:writes.get(positionBuffer),count});}
  },{get(t,k){return k in t?t[k]:/^[A-Z_0-9]+$/.test(String(k))?String(k):()=>({});}});
  const renderer=createHolodeckRoomRenderer({gl,gateRoomPreview:true});
  const matrix=(x=0)=>new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,x,-1.7,-12,1]);
  const views=[-.032,.032].map((x,eye)=>({eye,projectionMatrix:matrix(),transform:{inverse:{matrix:matrix(x)}}}));
  const frame={session:{renderState:{baseLayer:{framebuffer:{},getViewport:v=>({x:v.eye*400,y:0,width:400,height:400})}}}};
  const cube={...HOLODECK_CUBES.find(c=>c.id==='large'),position:[.28,1.25,-2.2],orientation:[0,Math.SQRT1_2,0,Math.SQRT1_2]};
  const empty=createHolodeckCubeGeometry({...cube,id:'non-matching'});
  for(const fps of [1,120]){
    lineDraws.length=0;
    const expected=createHolodeckCubeGeometry({...cube,frameRateSample:fps}).positions;
    assert.deepEqual(renderer.drawFrame(frame,{}, {pose:{views},cube:{cubes:[cube],frameRateSample:fps}}),{poseAvailable:true,viewCount:2});
    const eyes=lineDraws.filter(x=>x.data?.length===expected.length&&x.data.every((v,i)=>v===expected[i]));
    assert.equal(eyes.length,2);
    assert.deepEqual(eyes.map(x=>x.viewport),[[0,0,400,400],[400,0,400,400]]);
    assert.equal(eyes[0].buffer,eyes[1].buffer);
    // The object is turned 90 degrees; its local z=0 plane is now world x=center.x.
    for(let i=empty.positions.length;i<eyes[0].data.length;i+=3)assert.ok(Math.abs(eyes[0].data[i]-cube.position[0])<1e-6);
  }
  renderer.dispose();
});
