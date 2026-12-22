import assert from 'node:assert/strict';
import {createLivingDeckGeometryPrototype as prior} from '../living-deck-geometry-prototype.mjs';
import {createExpandedLivingDomePreview as expand} from '../living-deck-expanded-dome-preview.mjs';
import {buildFreightGeometry} from '../living-deck-freight-shaft-prototype.mjs';
import {TRANSFORMED_GATE_ROOM,resolveHolodeckMultiRegionMovement} from '../holodeck-multi-region-collision-v1.mjs';
import {createHolodeckRoomGeometry} from '../holodeck-room-v1.mjs';
import {createSweptLivingDeckFixture as swept} from './full-dome-proof-support/living-deck-swept-body-prototype.mjs';
import {buildSideLandingAperture} from './full-dome-proof-support/living-deck-side-aperture-prototype.mjs';
const g=expand(),f=buildFreightGeometry(g,TRANSFORMED_GATE_ROOM),old=prior(),a=buildSideLandingAperture(g);
assert.deepEqual(g.stairs,old.stairs);assert.deepEqual(g.landings,old.landings);
assert.equal(g.footprint.reduce((sum,[a,b,c,d])=>sum+(c-a)*(d-b),0),703.2);
const usable=f.upperSlabs.reduce((sum,{bounds:[a,,b,c,,d]})=>sum+(c-a)*(d-b),0);
assert.ok(Math.abs(usable-675.33)<1e-6);
assert.equal(g.apex,13.8);assert.ok(g.roof.length>650&&g.roof.flat(2).every(Number.isFinite));
for(const [x,z] of [[-9,-14],[9,-14],[-9,2],[9,2],[-7,4],[7,4],[-7,23],[7,23]]){
 assert.ok(f.upperSlabs.some(({bounds:[l,,n,r,,s]})=>x>l&&x<r&&z>n&&z<s),JSON.stringify({x,z}));
}
const parked=f.levelState({level:0,carY:0,speed:0,present:true,portalOpen:false,thresholdCovered:false});
const r=swept({...g,tiles:f.upperSlabs,guards:[...g.guards,...f.guards,...parked.blockers]},a);
const z=(a.z0+a.z1)/2,u=g.stairs.at(-1).bounds,uz=(u[2]+u[5])/2,x=g.landings[1].bounds[0]+.4;
let p={x:0,y:0,z},count=0;
function go(X,Z){const start=p,n=Math.max(1,Math.ceil(Math.hypot(X-start.x,Z-start.z)/.07));for(let i=1;i<=n;i++){
 const q={x:start.x+(X-start.x)*i/n,z:start.z+(Z-start.z)*i/n},v=r.walk(p,q);assert.ok(v.ok,JSON.stringify({p,q,v}));p=v.position;count++;
}}
go(x,z);go(x,uz);go(1.65,uz);assert.ok(Math.abs(p.y-4.2)<1e-6);
go(1.65,8.7);go(-3.075,8.7);go(-3.075,10.2);
assert.equal(r.walk({x:p.x,y:p.y,z:10.51},{x:p.x,z:10.73}).reason,'SOLID_OBSTACLE');
assert.equal(r.walk({x:6.98,y:4.2,z:4.7},{x:6.88,z:4.7}).reason,'SOLID_OBSTACLE');
go(-3.075,8.7);go(1.65,8.7);go(1.65,uz);go(x,uz);go(x,z);go(0,z);assert.equal(p.y,0);
let gate={x:0,z:2.55};for(let i=0;i<23;i++){const d=resolveHolodeckMultiRegionMovement(gate,{x:0,z:.2});gate={x:gate.x+d.x,z:gate.z+d.z};}
assert.ok(gate.x===0&&gate.z>6.45);
const off=createHolodeckRoomGeometry({gateRoomPreview:true});
const mesh=createHolodeckRoomGeometry({gateRoomPreview:true,livingDeckVisualPreview:true});
const roofY=(arr)=>Math.max(...Array.from(arr).filter((_,i)=>i%3===1));
assert.ok(roofY(off.solidPositions)<10&&Math.abs(roofY(mesh.solidPositions)-13.8)<1e-6);
console.log(JSON.stringify({roofTriangles:g.roof.length,grossM2:703.2,upperFloorAfterExistingWellsAndFreightM2:usable,normalGate:gate,continuousMockCommands:count,worldFrameRibSegments:g.frame.length,apexWorld:g.apex,apexAboveUpperDeck:g.apex-g.floorY,regularEntryUnchanged:true}));
const turn=[-5.25,6.61,-1.05,10.81], [sx,sz,sX,sZ]=f.opening;
assert.deepEqual(f.opening,[-4.8,10.97,-1.35,14.57]);
const xzOverlap=([x,z,X,Z],{bounds:[a,,b,A,,B]})=>x<A&&X>a&&z<B&&Z>b;
assert.ok(Math.abs(turn[1]-TRANSFORMED_GATE_ROOM.frontZ-.16)<1e-7);
for(const level of [0,4.2]){
 const state=f.levelState({level,carY:level,speed:0,present:true,portalOpen:true,thresholdCovered:true});
 const jambs=f.guards.filter(p=>p.bounds[1]>=level&&p.bounds[1]<level+2.7&&['left-post','right-post','portal-header'].includes(p.kind));
 assert.equal(jambs.length,3);
 assert.ok(jambs.every(p=>p.bounds[2]-turn[3]>=.15&&Math.abs(p.bounds[5]-p.bounds[2]-.08)<1e-7));
 assert.ok(!jambs.some(p=>xzOverlap(turn,p)));
 assert.equal(f.board(state,{x:(sx+sX)/2,width:2.9,depth:2.7,height:2,fromZ:9.3,toZ:12.77}),'SUPPORTED_STATIC_CROSSING');
 assert.ok(!state.blockers.some(p=>Math.abs(p.bounds[1]-level)<1e-7));
}
assert.ok(![...g.stairs,...g.landings,...g.guards].some(p=>xzOverlap(f.opening,p)));
assert.ok(!g.guards.some(p=>xzOverlap(turn,p)));
assert.ok(Math.hypot(2.9,2.7)<4.2);
console.log(JSON.stringify({shaft:f.opening,reservation:turn,marginsAtEnds:[.16,.16],assemblyWithinTurnPerSide:(4.2-Math.hypot(2.9,2.7))/2,doorClearancePerSide:(3.1-2.9)/2,jambRecess:.08,approvedOnlyInStaticAlignedFixture:true}));
