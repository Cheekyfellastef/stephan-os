import test from 'node:test';
import assert from 'node:assert/strict';
import { HOLODECK_DISPLAY as d } from '../apps/spatial-bridge/holodeck-layout-v1.mjs';
import {createHolodeckFurniture,createHolodeckFurnitureInteraction,SPATIAL_FURNITURE_STORAGE_KEY,FURNITURE_MOVEMENT_BOUNDS} from '../apps/spatial-bridge/holodeck-furniture-v1.mjs';
import {createHolodeckCubeStore,captureSpatialCheckpoint,CUBE_STORAGE_KEY,validateSavedFurniture} from '../apps/spatial-bridge/holodeck-cube-store-v1.mjs';
import {createHolodeckCubeScene} from '../apps/spatial-bridge/holodeck-cube-scene-v1.mjs';
import {createHolodeckDisplayRenderer} from '../apps/spatial-bridge/holodeck-display-renderer-v1.mjs';
import {displayHit} from '../apps/spatial-bridge/holodeck-screen-input-v1.mjs';

function setup() {
  const values=new Map(), writes=[];
  const storage={getItem:key=>values.get(key)??null,setItem(key,value){writes.push(key);values.set(key,value);}};
  const open=()=>{const f=createHolodeckFurniture({storage});createHolodeckCubeScene({furniture:f,store:createHolodeckCubeStore({storage})});return f;};
  return {storage,open,writes};
}
test('through the existing furniture grip and shared checkpoint, screen release persists independently',()=>{
  const {storage,open,writes}=setup(), f=open();
  f.nudge('keyboard',0,0.1);f.nudge('table',0,-0.1);
  assert.equal(captureSpatialCheckpoint(storage).kind,'snapshot');
  assert.equal('display' in captureSpatialCheckpoint(storage).furniture.offsets,false);
  const f2=open(), before=f2.getState();
  assert.deepEqual(f2.getOffset('display'),[0,0,0]);
  const source={targetRayMode:'tracked-pointer',gamepad:{mapping:'xr-standard',connected:true,buttons:[{}, {pressed:false}]},gripSpace:{},targetRaySpace:{}};
  let x=0;
  const pose=(cx,y,z)=>({transform:{position:{x:cx,y,z},orientation:{x:0,y:0,z:0,w:1}}});
  const frame={session:{inputSources:[source]},getPose:()=>pose(x,1.8,d.z+0.04)};
  const i=createHolodeckFurnitureInteraction({furniture:f2}), at=time=>i.update({time,frame,referenceSpace:{},pose:pose(0,1.6,-2),navigation:{x:0,y:0,z:0,yaw:0}});
  at(0);source.gamepad.buttons[1].pressed=true;at(16);assert.equal(i.getHeldId(),'display');
  const count=writes.length;
  x=0.5;for(let clock=32;clock<=256;clock+=16)at(clock);
  assert.equal(writes.length,count);assert.ok(f2.getOffset('display')[0]>0.15);
  source.gamepad.buttons[1].pressed=false;at(272);assert.equal(i.getHeldId(),null);
  assert.deepEqual(writes.slice(count),[CUBE_STORAGE_KEY]);
  const next=open();assert.deepEqual(next.getOffset('display'),f2.getOffset('display'));
  assert.deepEqual(next.getOffset('table'),before.table);
  assert.deepEqual(next.getOffset('keyboard'),before.keyboard);
  next.reset('display');assert.deepEqual(open().getOffset('display'),[0,0,0]);
});
test('old legacy offset records default display to the wall and invalid display coordinates never escape bounds',()=>{
  const {storage,open}=setup();
  storage.setItem(SPATIAL_FURNITURE_STORAGE_KEY,JSON.stringify({version:1,offsets:{table:[0,0,0],keyboard:[0,0,0]}}));
  const f=open();assert.deepEqual(f.getOffset('display'),[0,0,0]);
  f.setOffset('display',[NaN,0,0]);assert.deepEqual(f.getOffset('display'),[0,0,0]);
  f.setOffset('display',[500,500,-500]);const actual=f.getOffset('display');
  actual.forEach((v,i)=>{const [min,max]=FURNITURE_MOVEMENT_BOUNDS.display[i];assert.ok(v>=min-1e-9&&v<=max+1e-9);});
  assert.equal(validateSavedFurniture({version:1,offsets:{table:[0,0,0],keyboard:[0,0,0],display:[999,0,0]}}),null);
});
test('actual display buffer translation matches hit UVs while console vertices remain unchanged',()=>{
  const f=createHolodeckFurniture({storage:setup().storage});let vertices;
  const gl=new Proxy({bufferData(_target,v){vertices=Array.from(v);}},{
    get(t,prop){return prop in t?t[prop]:typeof prop==='string'&&/^[A-Z_0-9]+$/.test(prop)?1:()=>({});}
  });
  const render=createHolodeckDisplayRenderer({gl,screen:{render:()=>({revision:0})},furniture:f});
  assert.ok(render);render.update();const before=vertices;
  f.setOffset('display',[0.4,0.05,0.1]);render.update();
  const offset=f.getOffset('display');
  assert.ok(offset[0]>0.3);
  for(let i=0;i<6;i++)for(let axis=0;axis<3;axis++)assert.ok(Math.abs(vertices[i*6+axis]-before[i*6+axis]-offset[axis])<1e-6);
  assert.deepEqual(vertices.slice(36),before.slice(36));
  const center=[offset[0],(d.top+d.bottom)/2+offset[1],d.z+offset[2]+1];
  const hit=displayHit(center,[0,0,-1],offset);assert.ok(Math.abs(hit.u-0.5)<1e-9&&Math.abs(hit.v-0.5)<1e-9&&Math.abs(hit.distance-1)<1e-9);
  assert.equal(displayHit([d.halfWidth+0.2,...center.slice(1)],[0,0,-1]),null);
  assert.ok(displayHit([d.halfWidth+0.2,...center.slice(1)],[0,0,-1],offset));
  render.dispose();
});

import {createHolodeckRoomGeometry,createHolodeckRoomRenderer} from '../apps/spatial-bridge/holodeck-room-v1.mjs';

test('all four original luminous display tabs translate with the screen on repeated desktop and stereo draws',()=>{
  const g=createHolodeckRoomGeometry({gateRoomPreview:true});
  const range=g.furnitureRanges.display.solidPositions;
  const near=(a,b)=>Math.abs(a-b)<1e-5;
  const tabs=[];
  for(const x of [-3.6,-2.4,2.4,3.6]){
    const indices=[];
    for(let i=0;i<g.solidPositions.length;i+=3){
      const a=g.solidPositions;
      if((near(a[i],x-.04)||near(a[i],x+.04))&&(
        near(a[i+1],.4)&&near(a[i+2],d.z-.24)||
        near(a[i+1],.58)&&near(a[i+2],d.z)))indices.push(i);
    }
    assert.equal(indices.length,6,'original luminous tab is two triangles');
    tabs.push(...indices);
  }
  assert.equal(tabs.length,24);
  assert.ok(tabs.every(i=>i>=range.start&&i<range.end),'all four tabs belong to the moving display');
  const f=createHolodeckFurniture({storage:setup().storage});
  let bound;const writes=new Map(),viewports=[];
  const mock={drawingBufferWidth:800,drawingBufferHeight:400,createBuffer:()=>({}),
    bindBuffer(_target,handle){bound=handle;},bufferData(_target,data){writes.set(bound,Float32Array.from(data));},
    getShaderParameter:()=>true,getProgramParameter:()=>true,
    getAttribLocation:(_p,name)=>name,getUniformLocation:(_p,name)=>name,
    viewport(...args){viewports.push(args);}};
  const gl=new Proxy(mock,{get(t,k){return k in t?t[k]:/^[A-Z_0-9]+$/.test(String(k))?String(k):()=>({});}});
  const renderer=createHolodeckRoomRenderer({gl,furniture:f,gateRoomPreview:true});
  const [solidHandle]=[...writes].find(([,data])=>data.length===g.solidPositions.length&&data.every((v,i)=>v===g.solidPositions[i]));
  const check=()=>{
    const actual=writes.get(solidHandle),offset=f.getOffset('display');
    for(let i=0;i<actual.length;i++){
      const translated=i>=range.start&&i<range.end;
      assert.ok(near(actual[i],g.solidPositions[i]+(translated?offset[i%3]:0)),'no cumulative shift or detached tab at '+i);
    }
  };
  f.setOffset('display',[.4,.05,.1]);renderer.drawPreview();check();
  f.setOffset('display',[-.45,.12,.3]);
  const matrix=(x=0)=>new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,x,-1.7,-12,1]);
  const views=[-.032,.032].map((x,eye)=>({eye,projectionMatrix:matrix(),transform:{inverse:{matrix:matrix(x)}}}));
  const frame={session:{renderState:{baseLayer:{framebuffer:{},getViewport:v=>({x:v.eye*400,y:0,width:400,height:400})}}}};
  viewports.length=0;
  assert.deepEqual(renderer.drawFrame(frame,{}, {pose:{views}}),{poseAvailable:true,viewCount:2});
  assert.deepEqual(viewports,[[0,0,400,400],[400,0,400,400]]);check();
  f.setOffset('display',[.1,.02,.2]);renderer.drawPreview();check();
  renderer.dispose();
});
