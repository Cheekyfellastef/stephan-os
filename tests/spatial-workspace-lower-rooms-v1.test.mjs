import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import {createHolodeckFurniture} from '../apps/spatial-bridge/holodeck-furniture-v1.mjs';
import {createHolodeckCubeScene} from '../apps/spatial-bridge/holodeck-cube-scene-v1.mjs';
import {createHolodeckRoomGeometry} from '../apps/spatial-bridge/holodeck-room-v1.mjs';
import {captureSpatialCheckpoint,createHolodeckCubeStore,CUBE_STORAGE_KEY} from '../apps/spatial-bridge/holodeck-cube-store-v1.mjs';
import {HOLODECK_DISPLAY,HOLODECK_CUBES,HOLODECK_ROOM,HOLODECK_OBSTACLES,ONEILL_CYLINDER_VIEWPORTS} from '../apps/spatial-bridge/holodeck-layout-v1.mjs';
import {GATE_ROOM,crossesGateForward} from '../apps/spatial-bridge/holodeck-gate-room-v1.mjs';
import {gateRoomGeometry,HABITAT_ENDCAP_VIEW,sharedCylinderViewportGeometry} from '../apps/spatial-bridge/gate-room-geometry-v1.mjs';
import {resolveHolodeckMultiRegionMovement,holodeckGateDhdHit,TRANSFORMED_DHD,
  TRANSFORMED_GATE_ROOM,TRANSFORMED_GATE_PLANE} from '../apps/spatial-bridge/holodeck-multi-region-collision-v1.mjs';

const near=(a,b)=>Math.abs(a-b)<1e-5;
const floorArea=({halfWidth,frontZ,backZ})=>2*halfWidth*(backZ-frontZ);

test('both rooms double length and floor area with the unchanged corridor and centred Gate instruments',()=>{
  assert.equal(floorArea(HOLODECK_ROOM),360);
  assert.equal(floorArea(GATE_ROOM),288);
  assert.equal(HOLODECK_ROOM.backZ,3);
  assert.ok(near(TRANSFORMED_GATE_ROOM.frontZ,6.45));
  assert.ok(near(TRANSFORMED_GATE_ROOM.backZ,24.45));
  assert.ok(near(TRANSFORMED_GATE_PLANE.z,15.45));
  assert.ok(near(TRANSFORMED_DHD.x,2.02)&&near(TRANSFORMED_DHD.z,14.25));
  assert.ok(crossesGateForward({x:0,z:-6.6},{x:0,z:-7.4}));
  assert.ok(!crossesGateForward({x:0,z:-7.4},{x:0,z:-6.6}));
});

test('real Gate mesh includes full sidewalls and relocated far viewport surround',()=>{
  const mesh=gateRoomGeometry('idle');
  assert.equal(mesh.length%18,0);
  assert.ok(mesh.every(Number.isFinite));
  const vertices=Array.from({length:mesh.length/6},(_,i)=>mesh.slice(i*6,i*6+3));
  assert.ok(vertices.some(([x,,z])=>near(x,8.065)&&near(z,-16)));
  assert.ok(vertices.some(([x,y,z])=>near(x,6.4)&&near(y,.54)&&near(z,-15.96)));
  assert.ok(HABITAT_ENDCAP_VIEW.nearZ < GATE_ROOM.frontZ);
  assert.ok(near(ONEILL_CYLINDER_VIEWPORTS.center.position[2],HOLODECK_ROOM.frontZ+.08));
  for(const {position:[,,z],size:[,,width]} of [ONEILL_CYLINDER_VIEWPORTS.left,ONEILL_CYLINDER_VIEWPORTS.right]) {
    assert.equal(width,12);
    assert.equal(z-width/2,HOLODECK_ROOM.frontZ+3);
    assert.equal(z+width/2,HOLODECK_ROOM.backZ-3);
  }
  const view=sharedCylinderViewportGeometry();
  assert.ok(view.positions.some((v,i)=>i%3===2 && v<HOLODECK_ROOM.frontZ-2));
});

test('existing movement resolves into extensions without walking through corridor or Gate sidewalls',()=>{
  const move=(x,z,dx,dz,opts)=>{
    const d=resolveHolodeckMultiRegionMovement({x,z},{x:dx,z:dz},opts);
    return {x:x+d.x,z:z+d.z};
  };
  assert.equal(move(4,-5,0,-7).z,-12);
  assert.equal(move(3,-12,-6,0).x,-3);
  assert.ok(move(3,-5,-6,0).x>1.9);
  assert.ok(near(HOLODECK_OBSTACLES.find(x=>x.id==='console').minZ,-6));
  assert.equal(move(0,3,0,5).z,8);
  assert.equal(move(3,11,0,12).z,23);
  assert.ok(move(2,2.5,0,5).z<3.1);
  assert.ok(move(3,22,6,0).x<8);
  let crossed=false;
  move(0,13,0,4,{onWalk:(_from,_to,meta)=>{crossed=meta.crossedGate;}});
  assert.ok(crossed);
  const p=TRANSFORMED_DHD;
  assert.ok(holodeckGateDhdHit([p.x,p.y,p.z-1],[0,0,1]).gateDhd);
});

test('actual display fins retain original apparatus-local 24 cm extent',()=>{
  const g=createHolodeckRoomGeometry();
  const finZ=[];
  for(let i=0;i<g.solidPositions.length;i+=3) {
    const [x,y,z]=g.solidPositions.slice(i,i+3);
    if((near(Math.abs(x),2.36)||near(Math.abs(x),2.44)||near(Math.abs(x),3.56)||near(Math.abs(x),3.64))
       &&(near(y,.4)||near(y,.58))&&g.emissions[i/3]===1) finZ.push(z);
  }
  assert.equal(finZ.length,24);
  assert.ok(near(Math.min(...finZ),HOLODECK_DISPLAY.z-.24));
  assert.ok(near(Math.max(...finZ),HOLODECK_DISPLAY.z));
});

test('same storage key imports legacy poses and persists wider room through a fresh exact checkpoint',()=>{
  const data=new Map();
  const storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
  const legacy=HOLODECK_CUBES.map(({id,center})=>({id,position:[...center],orientation:[0,0,0,1],velocity:[0,0,0],angularVelocity:[0,0,0],sleeping:true}));
  storage.setItem(CUBE_STORAGE_KEY,JSON.stringify({version:1,cubes:legacy}));
  const initial=createHolodeckCubeStore({storage});
  assert.deepEqual(initial.load(),legacy);
  assert.equal(captureSpatialCheckpoint(storage).kind,'legacy');
  const cube=legacy.map(x=>({...x,position:[...x.position]}));
  cube[0].position=[8,1,-12];
  const furniture={version:1,offsets:{table:[-4,0,-11],keyboard:[0,0,0]}};
  assert.equal(initial.save(cube,{furniture}),true);
  assert.equal(captureSpatialCheckpoint(storage).kind,'snapshot');
  const restored=createHolodeckCubeStore({storage});
  assert.deepEqual(restored.load()[0].position,[8,1,-12]);
  assert.deepEqual(captureSpatialCheckpoint(storage).furniture.offsets.table,[-4,0,-11]);
  const prior=storage.getItem(CUBE_STORAGE_KEY);
  cube[0].position[2]=-16;
  assert.equal(restored.save(cube,{furniture}),false);
  assert.equal(storage.getItem(CUBE_STORAGE_KEY),prior);
  cube[0].position[2]=-12;
  assert.equal(restored.save(cube,{furniture:{version:1,offsets:{table:[-4,0,-13],keyboard:[0,0,0]}}}),false);
  assert.equal(storage.getItem(CUBE_STORAGE_KEY),prior);
});

test('v46 warm install precaches real shared room modules before v24, v29, v30, v31, v32, v33, v34, v35, v36, v37, v38, v39, v40, v41, v42, v43, v44 and v45 are retired',async()=>{
  const handler={},calls=[];
  const listeners={
    self:{location:{href:'https://fixture.invalid/apps/spatial-bridge/service-worker.js',origin:'https://fixture.invalid'},
      addEventListener:(name,cb)=>{handler[name]=cb;},
      skipWaiting:()=>calls.push('skip'),clients:{claim:()=>calls.push('claim')}},
    URL,
    caches:{open:async name=>({addAll:async assets=>calls.push([name,Array.from(assets)]),add:async()=>{}}),
      keys:async()=>['stephanos-spatial-workspace-v1-preview-camera-v24','stephanos-spatial-workspace-v1-preview-camera-v29','stephanos-spatial-workspace-v1-preview-camera-v30','stephanos-spatial-workspace-v1-preview-camera-v31','stephanos-spatial-workspace-v1-preview-camera-v32','stephanos-spatial-workspace-v1-preview-camera-v33','stephanos-spatial-workspace-v1-preview-camera-v34','stephanos-spatial-workspace-v1-preview-camera-v35','stephanos-spatial-workspace-v1-preview-camera-v36','stephanos-spatial-workspace-v1-preview-camera-v37','stephanos-spatial-workspace-v1-preview-camera-v38','stephanos-spatial-workspace-v1-preview-camera-v39','stephanos-spatial-workspace-v1-preview-camera-v40','stephanos-spatial-workspace-v1-preview-camera-v41','stephanos-spatial-workspace-v1-preview-camera-v42','stephanos-spatial-workspace-v1-preview-camera-v43','stephanos-spatial-workspace-v1-preview-camera-v44','stephanos-spatial-workspace-v1-preview-camera-v45','unrelated'],
      delete:async name=>calls.push(['delete',name])}
  };
  runInNewContext(readFileSync(new URL('../apps/spatial-bridge/service-worker.js',import.meta.url),'utf8'),listeners);
  const waitEvent=name=>new Promise(resolve=>handler[name]({waitUntil:resolve}));
  await waitEvent('install'); await waitEvent('activate');
  const [name,assets]=calls[0];
  assert.equal(name,'stephanos-spatial-workspace-v1-preview-camera-v46');
  for(const path of ['quest-entry.html','holodeck-baseline-v0.mjs','holodeck-room-v1.mjs','holodeck-layout-v1.mjs','holodeck-cube-store-v1.mjs','gate-room-geometry-v1.mjs','gate-exterior-owner.mjs','gate-exterior-batch.mjs','oneill-pass-plan.mjs','procedural-oneill.mjs','manufacturing-deck-world-v1.mjs']) assert.ok(assets.includes('./'+path));
  assert.deepEqual(calls.slice(1),['skip',['delete','stephanos-spatial-workspace-v1-preview-camera-v24'],['delete','stephanos-spatial-workspace-v1-preview-camera-v29'],['delete','stephanos-spatial-workspace-v1-preview-camera-v30'],['delete','stephanos-spatial-workspace-v1-preview-camera-v31'],['delete','stephanos-spatial-workspace-v1-preview-camera-v32'],['delete','stephanos-spatial-workspace-v1-preview-camera-v33'],['delete','stephanos-spatial-workspace-v1-preview-camera-v34'],['delete','stephanos-spatial-workspace-v1-preview-camera-v35'],['delete','stephanos-spatial-workspace-v1-preview-camera-v36'],['delete','stephanos-spatial-workspace-v1-preview-camera-v37'],['delete','stephanos-spatial-workspace-v1-preview-camera-v38'],['delete','stephanos-spatial-workspace-v1-preview-camera-v39'],['delete','stephanos-spatial-workspace-v1-preview-camera-v40'],['delete','stephanos-spatial-workspace-v1-preview-camera-v41'],['delete','stephanos-spatial-workspace-v1-preview-camera-v42'],['delete','stephanos-spatial-workspace-v1-preview-camera-v43'],['delete','stephanos-spatial-workspace-v1-preview-camera-v44'],['delete','stephanos-spatial-workspace-v1-preview-camera-v45'],'claim']);
});

test('actual furniture and cube moved beyond old limits restore together in fresh room',()=>{
  const data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
  const furniture=createHolodeckFurniture({storage});
  const scene=createHolodeckCubeScene({furniture,store:createHolodeckCubeStore({storage})});
  for(const offset of [[-7,0,0],[-7,0,-11]]) furniture.setOffset('table',offset);
  assert.deepEqual(furniture.getOffset('table'),[-7,0,-11]);
  const body=scene.getBody('small');
  body.grab('test');body.moveHeld([0,2,-2.2]);body.moveHeld([8,2,-2.2]);body.moveHeld([8,2,-12]);body.release();
  for(let i=0;i<960;i++)scene.advance(1/120);
  const placed=body.getState().position;
  assert.ok(near(placed[0],8)&&near(placed[2],-12),JSON.stringify(placed));
  assert.ok(scene.checkpoint(0,true));
  const restoredFurniture=createHolodeckFurniture({storage});
  const restoredScene=createHolodeckCubeScene({furniture:restoredFurniture,store:createHolodeckCubeStore({storage})});
  assert.deepEqual(restoredFurniture.getOffset('table'),[-7,0,-11]);
  assert.deepEqual(restoredScene.getBody('small').getState().position,placed);
});
