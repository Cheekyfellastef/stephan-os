import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createClosedFreightDemo,closedFreightPlatformBounds} from '../living-deck-closed-freight-demo-v1.mjs';
import {createExpandedLivingDomePreview} from '../living-deck-expanded-dome-preview.mjs';
import {buildFreightGeometry,FREIGHT_SHAFT} from '../living-deck-freight-shaft-prototype.mjs';
import {TRANSFORMED_GATE_ROOM} from '../holodeck-multi-region-collision-v1.mjs';
import {createHolodeckRoomGeometry} from '../holodeck-room-v1.mjs';

test('closed empty car fixed-step 4 second up/down, never admits boarding or cargo',()=>{
 const world=createClosedFreightDemo();assert.deepEqual(Object.keys(world).sort(),['advance','request','snapshot']);
 assert.equal(world.snapshot().height,0);assert.equal(world.request(0),false);assert.equal(world.request(2),false);
 assert.equal(world.request(1),true);assert.equal(world.request(0),false);assert.equal(world.advance(1),false);
 for(let i=0;i<100;i++)world.advance(.02);
 assert.equal(world.snapshot().height,2.1);assert.equal(world.snapshot().guardsClosed,true);assert.equal(world.snapshot().boardingEnabled,false);
 for(let i=0;i<100;i++)world.advance(.02);assert.equal(world.snapshot().height,4.2);assert.equal(world.snapshot().moving,false);
 assert.equal(world.request(0),true);for(let i=0;i<200;i++)world.advance(.02);assert.equal(world.snapshot().height,0);
});
test('all finite virtual heights match actual authored platform in closed shaft, both landings guarded',()=>{
 const freight=buildFreightGeometry(createExpandedLivingDomePreview(),TRANSFORMED_GATE_ROOM),[L,N,R,F]=FREIGHT_SHAFT;
 for(let i=0;i<=420;i++){const height=i/100,state=freight.levelState({level:0,carY:height,speed:i===0||i===420?0:1,present:true,portalOpen:false,thresholdCovered:false});
  assert.equal(state.valid,true);assert.equal(state.admitted,false);assert.equal(state.blockers.length,2);assert.equal(state.bridge,null);assert.equal(freight.board(state,{x:-3,width:1,depth:1,height:1,fromZ:9,toZ:12}),'LANDING_GUARDED');
  const b=closedFreightPlatformBounds(height);assert.deepEqual(b,state.car.bounds);assert.ok(b[0]>L&&b[3]<R&&b[2]>N&&b[5]<F);
 }
 for(const n of [-1,4.21,NaN,Infinity])assert.throws(()=>closedFreightPlatformBounds(n),/Invalid/);
});
test('isolated dynamic platform exactly replaces parked solid mesh; default/static decks unaffected',()=>{
 const normal=createHolodeckRoomGeometry({gateRoomPreview:true}),staticDeck=createHolodeckRoomGeometry({gateRoomPreview:true,livingDeckVisualPreview:true}),defaultWorld=createHolodeckRoomGeometry({gateRoomPreview:true,livingDeckWorld:true}),dynamic=createHolodeckRoomGeometry({gateRoomPreview:true,livingDeckWorld:true,freightCarDynamic:true});
 assert.equal(normal.freightCar,undefined);assert.equal(staticDeck.freightCar,undefined);assert.deepEqual(defaultWorld.solidPositions,staticDeck.solidPositions);
 assert.equal(dynamic.freightCar.solidPositions.length,108);assert.equal(dynamic.freightCar.solidPositions.length+dynamic.solidPositions.length,defaultWorld.solidPositions.length);
 const p=dynamic.freightCar.solidPositions;for(let a=0;a<3;a++){const v=Array.from(p).filter((_,i)=>i%3===a),b=closedFreightPlatformBounds(0);assert.ok(Math.abs(Math.min(...v)-b[a])<1e-6);assert.ok(Math.abs(Math.max(...v)-b[a+3])<1e-6);}
 assert.deepEqual(dynamic.domeGlass,staticDeck.domeGlass);
});
test('desktop opt-in only, current closed simulation, no XR/cargo changes and audited offline dependencies',()=>{
 const q=fs.readFileSync(new URL('../quest-entry.html',import.meta.url),'utf8'),r=fs.readFileSync(new URL('../holodeck-room-v1.mjs',import.meta.url),'utf8'),w=fs.readFileSync(new URL('../service-worker.js',import.meta.url),'utf8');
 for(const token of ['if(!event.isTrusted||!livingWorld||!desktopDeckAllowed()||!canDrawPreview())return;','livingWorld=null;freightDemo=null;walkPosition=null;','freightControls.hidden=!livingWorld;','freightHeight:freightDemo?.snapshot().height??MANUFACTURING_FLOOR','if(worldMode)throw new Error','freightCarDynamic:worldMode','if(height===freightBatch.height)return;'])assert.ok((q+r).includes(token),token);
 assert.doesNotMatch(q,/createClosedFreightDemo/);assert.match(q,/createClosedManufacturingFreightDemo/);assert.match(w,/preview-camera-v33/);for(const path of ['living-deck-closed-freight-demo-v1.mjs','tools/freight-lift-offline-preview/model.mjs'])assert.ok(w.includes("'./"+path+"'"));
});

test('actual renderer allocates car Position storage once and only updates fixed size subrange on changed heights',()=>{
 const s=fs.readFileSync(new URL('../holodeck-room-v1.mjs',import.meta.url),'utf8');
 const a=s.indexOf('  const freightBatch=geometry.freightCar?'),b=s.indexOf('  const roomArrays=',a);assert.ok(a>=0&&b>a);
 const g={solidPositions:new Float32Array(108),solidColors:new Float32Array(108),normals:new Float32Array(108),emissions:new Float32Array(36),texCoords:new Float32Array(72)},calls=[],buffers=[];
 let bound;const gl={ARRAY_BUFFER:1,DYNAMIC_DRAW:2,createBuffer:()=>({position:true}),bindBuffer:(_t,h)=>{bound=h;},bufferData:(_t,v)=>calls.push(['store',bound,v.length]),bufferSubData:(_t,offset,v)=>calls.push(['sub',bound,offset,v.length,v[1]])};
 const api=vm.runInNewContext(s.slice(a,b)+'\n({freightBatch,updateFreightCar})',{geometry:{freightCar:g},gl,buffers,buffer:()=>({}),closedFreightPlatformBounds,unifiedMode:false});
 const handle=api.freightBatch.Position;assert.deepEqual(calls,[['store',handle,108]]);api.updateFreightCar(0);api.updateFreightCar(1);api.updateFreightCar(1);api.updateFreightCar(4.2);
 assert.equal(calls.length,3);assert.deepEqual(calls[1],['sub',handle,0,108,1]);assert.deepEqual(calls[2].slice(0,4),['sub',handle,0,108]);assert.ok(Math.abs(calls[2][4]-4.2)<1e-6);assert.equal(buffers.length,1);
});
