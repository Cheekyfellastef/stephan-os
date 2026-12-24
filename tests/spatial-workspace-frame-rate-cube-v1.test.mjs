import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFrameRateCubeMeter, frameRateCubeSegments, createHolodeckCubeGeometry } from '../apps/spatial-bridge/holodeck-room-v1.mjs';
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
