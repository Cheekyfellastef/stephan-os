import {HOLODECK_BODY_RADIUS as radius} from '../../holodeck-layout-v1.mjs';
import {createUpperDeckSupportResolver} from './living-deck-support-prototype.mjs';
const eps=1e-6;
// Conservative continuous envelope: the swept bounding prism encloses the capsule.
// Floor may contain neighbouring stair treads up to two rises below the higher sole.
// Support is exact on axis-aligned authored boxes; no sparse sampling.
export function createSweptLivingDeckFixture(g,a,extraObstacles=[]){
 const c=g.normalCorridor;
 const ground=[c.minX+.1,0,c.entranceZ,a.wall,0,c.exitZ];
 const bridge=[a.wall,-.12,a.z0,a.wall+a.bridgeGap,0,a.z1];
 const landing={bounds:bridge,kind:'side-bridge'};
 const point=createUpperDeckSupportResolver({...g,normalCorridor:{...c,minX:ground[0],maxX:ground[3]},landings:[...g.landings,landing]});
 const floors=[ground,bridge,...[...g.tiles,...g.stairs,...g.landings].map(f=>f.bounds)];
 const blockers=[...g.walls.map(w=>w.bounds),...(g.guards??[]).map(w=>w.bounds),...extraObstacles];
 const wallPieces=a.pieces.map(([y,Y,z,Z])=>[a.wall-.001,y,z,a.wall+.001,Y,Z]);
 const overlaps=(p,b)=>p[0]<b[3]-eps&&p[3]>b[0]+eps&&p[1]<b[4]-eps&&p[4]>b[1]+eps&&p[2]<b[5]-eps&&p[5]>b[2]+eps;
 function walk(from,to,height=1.95){
   const reject=reason=>({ok:false,reason,position:from});
   if(!Number.isFinite(height)||height<=2*radius)return reject('INVALID_BODY');
   const next=point.walk(from,to);if(!next.ok)return next;
   const p=next.position, low=Math.min(from.y,p.y),high=Math.max(from.y,p.y);
   const env=[Math.min(from.x,p.x)-radius,low,Math.min(from.z,p.z)-radius,Math.max(from.x,p.x)+radius,high+height,Math.max(from.z,p.z)+radius];
   if(wallPieces.some(b=>overlaps(env,b)))return reject('JAMB_OR_LINTEL');
   if(blockers.some(b=>overlaps(env,b)))return reject('SOLID_OBSTACLE');
   const window=floors.filter(b=>b[4]>=high-.35-eps&&b[4]<=low+.35+eps);
   const cuts=(i,j)=>[env[i],...window.flatMap(b=>[b[i],b[j]]).filter(n=>n>env[i]&&n<env[j]),env[j]].sort((a,b)=>a-b);
   const xs=cuts(0,3),zs=cuts(2,5);
   for(let i=1;i<xs.length;i++)for(let j=1;j<zs.length;j++){
     const x=(xs[i-1]+xs[i])/2,z=(zs[j-1]+zs[j])/2;
     if(!window.some(b=>x>=b[0]-eps&&x<=b[3]+eps&&z>=b[2]-eps&&z<=b[5]+eps))return reject('SWEPT_EDGE_OR_WELL');
   }
   if(floors.some(b=>b[4]>low+.35+eps&&overlaps(env,b)))return reject('OVERHEAD_OR_RISER');
   return next;
 }
 return {walk};
}
