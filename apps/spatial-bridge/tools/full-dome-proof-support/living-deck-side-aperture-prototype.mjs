// Isolated #1717 visual/collision fixture; not wired to the renderer or player.
import {CORRIDOR_ENTRANCE as e,CORRIDOR_PASSAGE as c,addCorridorEntrance} from '../../holodeck-corridor-integration-v1.mjs';
import {HOLODECK_BODY_RADIUS as radius} from '../../holodeck-layout-v1.mjs';
export function buildSideLandingAperture(g){
 const [x0,y0,z0,x1,y1,z1]=g.landings[0].bounds, wall=c.width/2-.1, end=e.z+c.length, top=2.25, eps=1e-6;
 if(!(wall<x0&&x1>x0&&y1===0&&z0>e.z&&z1<end&&z1-z0>2*radius&&top<c.height))throw Error('Unexpected layout');
 const draw=Object.fromEntries(['solidPositions','solidColors','normals','emissions','texCoords','positions','colors'].map(k=>[k,[]]));
 addCorridorEntrance(draw);
 const original=Array.from({length:draw.solidPositions.length/9},(_,i)=>draw.solidPositions.slice(i*9,i*9+9));
 const exact=t=>[t[0],t[3],t[6]].every(x=>Math.abs(x-wall)<eps)&&Math.min(t[1],t[4],t[7])===0&&Math.max(t[1],t[4],t[7])===c.height&&Math.min(t[2],t[5],t[8])===e.z&&Math.max(t[2],t[5],t[8])===end;
 const removed=original.filter(exact);
 if(removed.length!==2)throw Error('Existing wall changed');
 const unaffected=original.filter(t=>!exact(t));
 const pieces=[[0,c.height,e.z,z0],[0,c.height,z1,end],[top,c.height,z0,z1]];
 const quad=(a,b,c,d)=>[[...a,...b,...c],[...a,...c,...d]];
 const wallTriangles=pieces.flatMap(([a,b,d,f])=>quad([wall,a,d],[wall,a,f],[wall,b,f],[wall,b,d]));
 const bridge=quad([wall,0,z0],[wall,0,z1],[x0,0,z1],[x0,0,z0]);
 // Conservative swept horizontal body along this single axis. No general
 // room movement solver: at the jamb it requires full radius and head height.
 function cross({fromX,toX,z,height,y=0}={}){
   if(![fromX,toX,z,height,y].every(Number.isFinite)||y!==0||height<=0)return 'INVALID_POSE';
   if(!((fromX<wall&&toX>wall)||(fromX>wall&&toX<wall)))return 'NOT_A_CROSSING';
   if(z-radius<z0-eps||z+radius>z1+eps||height>top)return 'WALL_OR_LINTEL';
   const lo=Math.min(fromX,toX)-radius,hi=Math.max(fromX,toX)+radius;
   if(lo < -wall-eps||hi>x1+eps)return 'UNSUPPORTED_EDGE';
   return 'ADMITTED_FIXTURE';
 }
 return {wall,z0,z1,top,original,removed,unaffected,pieces,wallTriangles,bridge,triangles:[...unaffected,...wallTriangles,...bridge],bridgeGap:x0-wall,cross};
}
