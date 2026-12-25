// Desktop manufacturing geometry/support source; no launcher admission or active freight operation.
import {createExpandedLivingDomePreview as expand} from './living-deck-expanded-dome-preview.mjs';
import {buildSideLandingAperture} from './living-deck-side-aperture-prototype.mjs';
import {createSweptLivingDeckFixture} from './living-deck-swept-body-prototype.mjs';
import {createVirtualPrinterBay} from './spatial-virtual-printer-bay-shell.mjs';
import {carFixture} from './tools/freight-lift-offline-preview/model.mjs';
import {buildFreightGeometry} from './living-deck-freight-shaft-prototype.mjs';
import {TRANSFORMED_GATE_ROOM,transformGateRoomObstacles} from './holodeck-multi-region-collision-v1.mjs';
import {HOLODECK_ROOM,HOLODECK_OBSTACLES} from './holodeck-layout-v1.mjs';
import {CORRIDOR_OBSTACLES,CORRIDOR_ENTRANCE,CORRIDOR_PASSAGE} from './holodeck-corridor-integration-v1.mjs';
export const LOWER=-8.4,CATWALK=-4.2,UPPER=4.2,CORE=Object.freeze([-10,-15,10,24.45]),WING=Object.freeze([-15,8.55,-10,17.9]),TOP_SERVICE=Object.freeze([-15,8.55,-8,17.9]),SHAFT=Object.freeze([-14.4,13.8,-10.45,17.7]);
export const PRINTERS=Object.freeze([{id:'normal',x:5,z:21},{id:'large',x:0,z:21},{id:'xl',x:-5,z:21}]);
export const overlaps=(a,b)=>Math.min(a[2],b[2])>Math.max(a[0],b[0])+1e-8&&Math.min(a[3],b[3])>Math.max(a[1],b[1])+1e-8;
export const fits=(r,outer)=>r[0]>=outer[0]&&r[1]>=outer[1]&&r[2]<=outer[2]&&r[3]<=outer[3];
const box=(r,y,Y,kind)=>({bounds:[r[0],y,r[1],r[2],Y,r[3]],kind}),rect=({bounds:b})=>[b[0],b[2],b[3],b[5]],mirror=({bounds:[x,y,z,X,Y,Z],kind})=>({bounds:[-X,y,z,-x,Y,Z],kind});
function cut(r,h){if(!overlaps(r,h))return[r];const [l,n,R,F]=r,[a,b,A,B]=h;return [[l,n,a,F],[A,n,R,F],[a,n,A,b],[a,B,A,F]].map(x=>[Math.max(x[0],l),Math.max(x[1],n),Math.min(x[2],R),Math.min(x[3],F)]).filter(x=>x[0]<x[2]&&x[1]<x[3]);}
export function createManufacturingDeckGeometry(){
 const old=expand(),a=buildSideLandingAperture(old);
 // Two source-sized straight flights: west corridor to perimeter catwalk,
 // then separate interior descent away from manufacturing staging. Solver
 // coordinates mirror real west x, and use incumbent swept support.
 const tread=.28,rise=.175,n=24,z0=a.z0,z1=a.z1,secondZ0=-9,secondZ1=-7.8;
 const stairs=[],landings=[{bounds:[a.wall+.1,-.12,z0,2,0,z1],kind:'west-entry-landing'}],guards=[];
 const rail=(x,Z,X,ZZ,y)=>guards.push(box([x,Z-.04,X,Z],y,y+1.1,'down-flight-guard'),box([x,ZZ,X,ZZ+.04],y,y+1.1,'down-flight-guard'));
 for(let i=0;i<n;i++){
  const x=2+i*tread,X=x+tread,y=-(i+1)*rise;
  stairs.push(box([x,z0,X,z1],y-rise,y,'catwalk-stair-tread'));rail(x,z0,X,z1,y);
  const X2=7.6-i*tread,x2=X2-tread,y2=CATWALK-(i+1)*rise;
  stairs.push(box([x2,secondZ0,X2,secondZ1],y2-rise,y2,'factory-stair-tread'));rail(x2,secondZ0,X2,secondZ1,y2);
 }
 const catwalkOpening=[-8.72,z0,-7.6,z1];
 const catwalk=[[-10,-15,-7.6,24.45],[7.6,-15,10,24.45],[-7.6,-15,7.6,-12.6],[-7.6,22.05,7.6,24.45]].flatMap(r=>cut(r,catwalkOpening)).map(r=>box(r,CATWALK-.16,CATWALK,'catwalk-floor'));
 const catwalkGuards=[];
 for(const [a0,a1] of [[-12.6,secondZ0],[secondZ1,z0],[z1,22.05]])catwalkGuards.push(box([-7.64,a0,-7.6,a1],CATWALK,CATWALK+1.1,'catwalk-inner-guard'));
 catwalkGuards.push(box([7.6,-12.6,7.64,22.05],CATWALK,CATWALK+1.1,'catwalk-inner-guard'),box([-7.6,-12.64,7.6,-12.6],CATWALK,CATWALK+1.1,'catwalk-inner-guard'),box([-7.6,22.05,7.6,22.09],CATWALK,CATWALK+1.1,'catwalk-inner-guard'),box([-10,8.55,-9.96,17.9],CATWALK,CATWALK+1.1,'catwalk-outer-service-guard'));
 const floors=[...cut(CORE,SHAFT),...cut(WING,SHAFT)].map(r=>box(r,LOWER-.11,LOWER,'manufacturing-floor'));
 const downOpening=[-8.72,a.z0,-a.wall,a.z1];
 const ceiling=[...cut(CORE,downOpening),...cut(WING,SHAFT)].map(r=>box(r,-.11,-.01,'manufacturing-ceiling'));
 const upper=cut(TOP_SERVICE,SHAFT).map(r=>box(r,4.04,4.2,'upper-service-floor'));
 const lowerWalls=[[-10,-15,-9.88,8.55],[-10,17.9,-9.88,24.45],[9.88,-15,10,24.45],[-10,-15,10,-14.88],[-10,24.33,10,24.45],[-15,8.55,-14.88,17.9],[-15,8.55,-10,8.67],[-15,17.78,-10,17.9]].map(r=>box(r,LOWER,-.11,'manufacturing-wall'));
 const upperWalls=[[-15,8.55,-14.88,17.9],[-15,8.55,-8,8.67],[-15,17.78,-8,17.9],[-8.12,8.55,-8,8.7],[-8.12,12.9,-8,17.9]].map(r=>box(r,UPPER,6.9,'upper-service-wall'));
 const entryRails=[box([-2,a.z0-.08,-a.wall,a.z0],0,1.1,'west-bridge-guard'),box([-2,a.z1,-a.wall,a.z1+.08],0,1.1,'west-bridge-guard')];

 // New larger virtual shaft reserves real carrier clearance; only static
 // endpoint guards and parked empty platform. No boarding or motion methods.
 const [L,N,R,F]=SHAFT,C=(L+R)/2,t=.12,clearWidth=3.60,clearDepth=3.40,clearHeight=2.60,doorL=C-clearWidth/2,doorR=C+clearWidth/2;
 const shaftParts=[LOWER,UPPER].flatMap(y=>[
   box([L-.08,N,L,F],y,y+1.1,'west-guard'),box([R,N,R+.08,F],y,y+1.1,'east-guard'),
   box([L,F,R,F+.08],y,y+1.1,'rear-guard'),box([L,N,doorL,N+.08],y,y+clearHeight,'left-post'),
   box([doorR,N,R,N+.08],y,y+clearHeight,'right-post'),box([doorL,N,doorR,N+.08],y+clearHeight,y+clearHeight+.08,'portal-header'),
   box([doorL,N-.08,doorR,N],y,y+1.1,'closed-landing-guard')]);
 shaftParts.push({bounds:closedManufacturingPlatformBounds(LOWER),kind:'static-car-platform'});
 const shaftEnclosure=[box([L-t,N,L,F+t],LOWER,6.9,'sealed-west-wall'),box([R,N,R+t,F+t],LOWER,6.9,'sealed-east-wall'),box([L,F,R,F+t],LOWER,6.9,'sealed-rear-wall'),box([L,N-t,R,N],LOWER+clearHeight,UPPER,'sealed-intermediate-wall')];
 const shaftClearance=Object.freeze({width:clearWidth,depth:clearDepth,height:clearHeight});
 // Physical under-stair infill beneath each flight, not through either exit.
 const underStairBarriers=[];
 for(const {bounds:[x,y,z,X,Y,Z],kind} of stairs){const floor=kind==='catwalk-stair-tread'?CATWALK:LOWER;if(y>floor+1e-6)underStairBarriers.push(box([x,z-.04,X,z],floor,y,'under-stair-barrier'),box([x,Z,X,Z+.04],floor,y,'under-stair-barrier'));}
 const first=stairs[0].bounds,second=stairs[1].bounds;
 underStairBarriers.push(box([first[0]-.04,first[2],first[0],first[5]],CATWALK,first[1],'under-stair-barrier'),box([second[3],second[2],second[3]+.04,second[5]],LOWER,second[1],'under-stair-barrier'));
 const parts=PRINTERS.flatMap(({id,x,z})=>createVirtualPrinterBay(id).parts.map(p=>({bounds:[p.min[0]+x,p.min[1]+LOWER,p.min[2]+z,p.max[0]+x,p.max[1]+LOWER,p.max[2]+z],kind:id+':'+p.id})));
 const footprints=PRINTERS.map(({id})=>{const p=parts.filter(x=>x.kind.startsWith(id+':')).map(rect);return [Math.min(...p.map(x=>x[0])),Math.min(...p.map(x=>x[1])),Math.max(...p.map(x=>x[2])),Math.max(...p.map(x=>x[3]))];});
 // Existing pure swept support solver is exercised in mirrored coordinates only; no live attachment.
 // The solid lower floor remains; its under-stair footprint is not admitted walking support.
 const underStair=[-7.6,secondZ0,-.88,secondZ1];
 const navFloors=floors.flatMap(p=>cut(rect(p),underStair).map(r=>box(r,LOWER-.11,LOWER,'lower-walk-support')));
 const lowerBlockers=[...lowerWalls,...ceiling,...shaftEnclosure,...shaftParts.filter(p=>p.bounds[1]<0),...footprints.map(r=>box(r,LOWER,0,'printer-footprint')),...entryRails,...catwalkGuards,...underStairBarriers.map(mirror)].map(mirror);
 const solver=createSweptLivingDeckFixture({...old,tiles:[...navFloors,...catwalk].map(mirror),stairs,landings,guards,walls:[]},a,lowerBlockers.map(p=>p.bounds));
 return {floors,lowerWalkFloors:navFloors,ceiling,upper,catwalk,catwalkGuards,lowerWalls,upperWalls,entryRails,downOpening,stairs:stairs.map(mirror),landings:landings.map(mirror),guards:guards.map(mirror),shaftParts,shaftEnclosure,shaftClearance,underStairBarriers:underStairBarriers.map(mirror),parts,footprints,solver,aperture:a,old,existingGateShaftRetained:true,boardingAllowed:false};
}



// Existing bounded support fixture, mapped back into the real west world.
// Deliberately not wired into live normal input until coherent replacement.
export function createManufacturingDeckWorld(){
 const g=createManufacturingDeckGeometry(),a=g.aperture;
 const start=()=>({x:0,y:0,z:(a.z0+a.z1)/2});
 function move(from,delta){
  if(!from||![from.x,from.y,from.z,delta?.x,delta?.z].every(Number.isFinite)||Math.hypot(delta.x,delta.z)>.360001)return {ok:false,position:from,reason:'INVALID_STEP'};
  const n=Math.max(1,Math.ceil(Math.hypot(delta.x,delta.z)/.07));let position={...from,x:-from.x};
  for(let i=1;i<=n;i++){const r=g.solver.walk(position,{x:-(from.x+delta.x*i/n),z:from.z+delta.z*i/n});if(!r.ok)return {ok:false,position:{...position,x:-position.x},reason:r.reason};position=r.position;}
  return {ok:true,position:{...position,x:-position.x}};
 }
 return Object.freeze({start,move});
}

// Empty, guarded virtual freight only. The incumbent 4.2m/four-second model
// is rescaled in distance AND time by three, preserving peak speed.
const FREIGHT_SCALE=(UPPER-LOWER)/4.2;
export function closedManufacturingPlatformBounds(height){
 if(!Number.isFinite(height)||height<LOWER||height>UPPER)throw Error('Invalid manufacturing virtual freight height');
 const [L,N,R,F]=SHAFT,C=(L+R)/2;return Object.freeze([C-1.8,height-.14,N+.25,C+1.8,height,F-.25]);
}
export function createClosedManufacturingFreightDemo(){
 const model=carFixture({car:{w:3.60,d:3.40,h:2.60},door:{w:3.60,h:2.60}});
 const snapshot=()=>{const {z,landing,moving}=model.snapshot();const height=landing===0?LOWER:landing===1?UPPER:Math.min(UPPER,Math.max(LOWER,LOWER+z*FREIGHT_SCALE));return Object.freeze({height,landing,moving,guardsClosed:true,boardingEnabled:false});};
 const request=level=>model.call(level);
 const advance=seconds=>Number.isFinite(seconds)&&seconds>=0&&seconds<=.1&&model.elapsed(seconds/FREIGHT_SCALE,{shaftClear:true,doorClosed:true});
 return Object.freeze({snapshot,request,advance});
}

// Actual upper service aperture source. Retain the incumbent gate shaft and
// guards during isolated qualification; no new active lift or launcher.
export function createManufacturingUpperTransferGeometry(){
 const m=createManufacturingDeckGeometry(),old=m.old,source=buildFreightGeometry(old,TRANSFORMED_GATE_ROOM),parked=source.levelState({level:0,carY:0,speed:0,present:true,portalOpen:false,thresholdCovered:false});
 const z0=8.7,z1=12.9,wallX=-8,walls=[];let replaced=0,removedPilaster=0;
 for(const part of old.walls){
  const [x,y,z,X,Y,Z]=part.bounds;
  if(part.kind==='dome-side-wall'&&x===wallX&&z<z0&&Z>z1){walls.push(box([x,z,X,z0],y,Y,part.kind),box([x,z1,X,Z],y,Y,part.kind));replaced++;continue;}
  if(part.kind==='virtual-perimeter-pilaster'&&x===wallX&&z>=z0&&Z<=z1){removedPilaster++;continue;}
  walls.push(part);
 }
 if(replaced!==1||removedPilaster!==1)throw Error('Manufacturing upper portal preimage changed');
 const upperWalls=[...walls,...m.upperWalls,...m.shaftEnclosure.filter(p=>p.bounds[4]>UPPER)];
 const deck={...old,tiles:[...source.upperSlabs,...m.upper],walls:upperWalls,guards:[...old.guards,...source.guards,...parked.blockers,...m.shaftParts.filter(p=>p.bounds[1]>=UPPER)]};
 const solver=createSweptLivingDeckFixture(deck,m.aperture);
 return Object.freeze({deck,solver,domeWalls:walls,aperture:Object.freeze({x:wallX,z0,z1,height:2.4}),replaced,removedPilaster,oldShaftRetained:true});
}

// Coherent source-only shell/support: one y-continuous solver for both stair
// entrances and all decks. The old lift opening is filled ONLY in this
// isolated replacement, after the new closed shaft is present.
export function createManufacturingUnifiedGeometry(){
 const originalM=createManufacturingDeckGeometry(),u=createManufacturingUpperTransferGeometry(),old=originalM.old,a=originalM.aperture;
 const {liftWell:h}=old;
 const restoredLegacyLift=box([h.x0,h.z0,h.x1,h.z1],4.04,4.2,'restored-legacy-upper-floor');
 const restoredGateFloor=box([-8,TRANSFORMED_GATE_ROOM.frontZ,8,TRANSFORMED_GATE_ROOM.backZ],-.11,-.01,'restored-gate-floor');
 const restoredGateCeiling=box([-8,TRANSFORMED_GATE_ROOM.frontZ,8,TRANSFORMED_GATE_ROOM.backZ],TRANSFORMED_GATE_ROOM.height-.01,TRANSFORMED_GATE_ROOM.height+.09,'restored-gate-ceiling');
 // One physical slab serves both Gate floor and factory ceiling. Do not emit
 // coplanar opaque boxes over the same 288m² from two visual owners.
 const m={...originalM,ceiling:originalM.ceiling.flatMap(p=>cut(rect(p),rect(restoredGateFloor)).map(r=>box(r,p.bounds[1],p.bounds[4],p.kind)))};
 const upperTiles=[...old.tiles,restoredLegacyLift,...m.upper];
 const upperGuards=old.guards.filter(p=>!p.kind.startsWith('lift-well-guard'));
 const zeroFloors=[box([-HOLODECK_ROOM.halfWidth,HOLODECK_ROOM.frontZ,HOLODECK_ROOM.halfWidth,HOLODECK_ROOM.backZ],-.1,0,'holodeck-support'),box([-8,TRANSFORMED_GATE_ROOM.frontZ,8,TRANSFORMED_GATE_ROOM.backZ],-.1,0,'gate-support')];
 const westBridge=box([-m.old.landings[0].bounds[0],a.z0,-a.wall,a.z1],-.12,0,'west-bridge');
 const span0=CORRIDOR_ENTRANCE.z,span1=span0+CORRIDOR_PASSAGE.length,w=a.wall;
 const westWall=[[0,CORRIDOR_PASSAGE.height,span0,a.z0],[0,CORRIDOR_PASSAGE.height,a.z1,span1],[a.top,CORRIDOR_PASSAGE.height,a.z0,a.z1]].map(([y,Y,z,Z])=>box([-w-.001,z,-w+.001,Z],y,Y,'west-corridor-wall'));
 const deck0Walls=[box([-10,HOLODECK_ROOM.backZ,-w,HOLODECK_ROOM.backZ+.03],0,3.2,'holodeck-back-wall'),box([w,HOLODECK_ROOM.backZ,10,HOLODECK_ROOM.backZ+.03],0,3.2,'holodeck-back-wall'),box([-8,span1-.03,-w,span1],0,3.4,'gate-entry-wall'),box([w,span1-.03,8,span1],0,3.4,'gate-entry-wall')];
 const deck0Obstacles=[...HOLODECK_OBSTACLES,...CORRIDOR_OBSTACLES,...transformGateRoomObstacles()].map(o=>box([o.minX,o.minZ,o.maxX,o.maxZ],0,3.4,'deck0-obstacle'));
 const guards=[...upperGuards,...m.guards,...m.catwalkGuards,...m.entryRails,...m.shaftParts.filter(p=>p.kind!=='static-car-platform')];
 const walls=[...u.deck.walls,...m.lowerWalls,...m.ceiling,restoredGateFloor,...m.shaftEnclosure,...m.underStairBarriers,...westWall,...deck0Walls,...deck0Obstacles,...m.footprints.map(r=>box(r,LOWER,LOWER+3.4,'factory-printer-obstacle'))];
 const geometry={...old,tiles:[...zeroFloors,westBridge,...upperTiles,...m.lowerWalkFloors,...m.catwalk],stairs:[...old.stairs,...m.stairs],landings:[...old.landings,...m.landings],walls,guards};
 return {m,u,geometry,aperture:a,upperTiles,upperGuards,restoredGateFloor,restoredGateCeiling,oldFreightRemovedInSourceOnly:true};
}
export function createManufacturingUnifiedWorld(){
 const g=createManufacturingUnifiedGeometry(),a=g.aperture;
 // Exact numeric obstacle snapshot; unchanged scene uses the same prepared
 // support solver, with no per-frame geometry reconstruction.
 let solver=null,priorObstacles=null;
 const start=()=>({x:0,y:0,z:1.4});
 function move(from,delta,dynamicObstacles=[]){
  if(!from||![from.x,from.y,from.z,delta?.x,delta?.z].every(Number.isFinite)||Math.hypot(delta.x,delta.z)>.360001||!Array.isArray(dynamicObstacles)||dynamicObstacles.some(o=>![o?.minX,o?.minZ,o?.maxX,o?.maxZ].every(Number.isFinite)||o.minX>o.maxX||o.minZ>o.maxZ))return {ok:false,position:from,reason:'INVALID_STEP_OR_OBSTACLE'};
  const obstacleRows=dynamicObstacles.map(o=>[o.minX,0,o.minZ,o.maxX,3.4,o.maxZ]);
  const obstacleIdentity=JSON.stringify(obstacleRows);
  if(!solver||obstacleIdentity!==priorObstacles){solver=createSweptLivingDeckFixture(g.geometry,a,obstacleRows);priorObstacles=obstacleIdentity;}
  const n=Math.max(1,Math.ceil(Math.hypot(delta.x,delta.z)/.07));let position=from;
  for(let i=1;i<=n;i++){const r=solver.walk(position,{x:from.x+delta.x*i/n,z:from.z+delta.z*i/n});if(!r.ok)return {ok:false,position,reason:r.reason};position=r.position;}
  return {ok:true,position};
 }
 return Object.freeze({start,move});
}
