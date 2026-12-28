import {createExpandedLivingDomePreview} from './living-deck-expanded-dome-preview.mjs';
import {buildFreightGeometry} from './living-deck-freight-shaft-prototype.mjs';
import {TRANSFORMED_GATE_ROOM} from './holodeck-multi-region-collision-v1.mjs';
import {createSweptLivingDeckFixture} from './living-deck-swept-body-prototype.mjs';
import {buildSideLandingAperture} from './living-deck-side-aperture-prototype.mjs';
import {VIRTUAL_PRINTER_PLACEMENTS,virtualPrinterNavigationObstacles} from './spatial-virtual-printer-placed-v1.mjs';
import {createVirtualPrinterBay} from './spatial-virtual-printer-bay-shell.mjs';

// Desktop-only virtual walking route. The lift remains parked and both freight
// portals are closed; movement is conservative and only on authored supports.
export function createLivingDeckWorld(){
  const geometry=createExpandedLivingDomePreview(),aperture=buildSideLandingAperture(geometry);
  const freight=buildFreightGeometry(geometry,TRANSFORMED_GATE_ROOM);
  const parked=freight.levelState({level:0,carY:0,speed:0,present:true,portalOpen:false,thresholdCovered:false});
  const deck={...geometry,tiles:freight.upperSlabs,guards:[...geometry.guards,...freight.guards,...parked.blockers]};
  const footprints=virtualPrinterNavigationObstacles();
  const printers=VIRTUAL_PRINTER_PLACEMENTS.map((spec,i)=>{const bay=createVirtualPrinterBay(spec.id),f=footprints[i];return [f.minX,Math.min(...bay.parts.map(p=>p.min[1])),f.minZ,f.maxX,Math.max(...bay.parts.map(p=>p.max[1])),f.maxZ];});
  const start=()=>({x:0,y:0,z:(aperture.z0+aperture.z1)/2});
  function move(from,delta,dynamicObstacles=[]){
    if(!from||![from.x,from.y,from.z,delta?.x,delta?.z].every(Number.isFinite)||Math.hypot(delta.x,delta.z)>.360001)return {ok:false,position:from,reason:'INVALID_STEP'};
    if(!Array.isArray(dynamicObstacles)||dynamicObstacles.some(o=>![o?.minX,o?.minZ,o?.maxX,o?.maxZ].every(Number.isFinite)||o.minX>o.maxX||o.minZ>o.maxZ))return {ok:false,position:from,reason:'INVALID_OBSTACLE'};
    const dynamic=dynamicObstacles.map(o=>[o.minX,0,o.minZ,o.maxX,4.2,o.maxZ]);
    const solver=createSweptLivingDeckFixture(deck,aperture,[...printers,...dynamic]);
    const n=Math.max(1,Math.ceil(Math.hypot(delta.x,delta.z)/.07));let position=from;
    for(let i=1;i<=n;i++){const next=solver.walk(position,{x:from.x+delta.x*i/n,z:from.z+delta.z*i/n});if(!next.ok)return {ok:false,position,reason:next.reason};position=next.position;}
    return {ok:true,position};
  }
  return Object.freeze({start,move});
}
export function livingDeckDesktopAllowed({finePointer=false,mobile=true}={}){return finePointer===true&&mobile===false;}
