// Private #1717 geometry prototype only. Coordinates in metres; not a navigation region.
import {HOLODECK_ROOM} from './holodeck-layout-v1.mjs';
import {CORRIDOR_ENTRANCE,CORRIDOR_PASSAGE} from './holodeck-corridor-integration-v1.mjs';
export function createLivingDeckGeometryPrototype(){
 const ground=0, floorY=4.2, w=5.4,z0=-6,z1=15, wallTop=6.6;
 const side=CORRIDOR_PASSAGE.width/2, z=CORRIDOR_ENTRANCE.z+.45, tread=.28,rise=.175,n=12;
 const start=2,end=start+tread*n, stairWidth=1.2, lane2=z+1.55;
 const stairWell={x0:start,x1:w,z0:z,z1:lane2+stairWidth};
 const liftWell={x0:-3.15,x1:-side,z0:z,z1:z+1.6};
 const tiles=[], walls=[], stairs=[], frame=[];
 const positive=(a,b)=>b>a;
 const inside=(h,x,y)=>x>h.x0&&x<h.x1&&y>h.z0&&y<h.z1;
 const xs=[-w,liftWell.x0,liftWell.x1,stairWell.x0,w];
 const zs=[z0,stairWell.z0,liftWell.z1,stairWell.z1,z1];
 for(let i=1;i<xs.length;i++)for(let j=1;j<zs.length;j++){
  const [a,b]=xs.slice(i-1,i+1),[c,d]=zs.slice(j-1,j+1);
  if(!positive(a,b)||!positive(c,d))continue;
  if([stairWell,liftWell].some(h=>inside(h,(a+b)/2,(c+d)/2)))continue;
  tiles.push({bounds:[a,floorY-.16,c,b,floorY,d],kind:'upper-floor'});
 }
 const box=(x1,y1,z1,x2,y2,z2,kind)=>({bounds:[x1,y1,z1,x2,y2,z2],kind});
 walls.push(box(-w,floorY,z0,-w+.12,wallTop,z1,'west-wall'));
 // Open upper stair landing, not a wall through the turning path.
 for(const [lo,hi] of [[z0,z],[stairWell.z1,z1]])walls.push(box(w-.12,floorY,lo,w,wallTop,hi,'east-wall'));
 walls.push(box(-w,floorY,z0,w,wallTop,z0+.12,'front-wall'),box(-w,floorY,z1-.12,w,wallTop,z1,'rear-wall'));
 for(let i=0;i<n;i++){
   const lowTop=(i+1)*rise, highTop=(n+i+1)*rise;
   stairs.push(box(start+i*tread,lowTop-rise,z,start+(i+1)*tread,lowTop,z+stairWidth,'lower-tread'));
   stairs.push(box(end-(i+1)*tread,highTop-rise,lane2,end-i*tread,highTop,lane2+stairWidth,'upper-tread'));
 }
 const landings=[box(side,ground-.12,z,start,ground,z+stairWidth,'corridor-side-landing'),
  box(end,n*rise-.16,z,end+1.45,n*rise,lane2+stairWidth,'turn-landing')];
 for(const zz of [z0,-.75,4.5,9.75,z1]){
  const arch=[];
  for(let k=0;k<=16;k++){const a=Math.PI*k/16;arch.push([w*Math.cos(a),wallTop+2.4*Math.sin(a),zz]);}
  for(let i=1;i<arch.length;i++)frame.push([arch[i-1],arch[i]]);
 }
 // Private authored safety geometry: continuous filled edge panels and visible caps.
 const guards=[],guardH=1.1,panel=.04,cap=.08;
 function edge(axis,fixed,lo,hi,y,inward,kind){
   if(hi-lo<1e-6)return;
   for(const [base,top,thick,suffix] of [[0,guardH-.07,panel,'infill'],[guardH-.07,guardH,cap,'cap']]){
     const near=fixed+inward*thick/2-thick/2,far=near+thick;
     guards.push(axis==='z'?box(lo,y+base,near,hi,y+top,far,kind+'-'+suffix):
                           box(near,y+base,lo,far,y+top,hi,kind+'-'+suffix));
   }
 }
 // Both flight edges; the exact tread sequence leaves no horizontal panel gaps.
 for(const {bounds:[a,,c,b,f,d]} of stairs){
   edge('z',c,a,b,f,1,'flight-rail'); edge('z',d,a,b,f,-1,'flight-rail');
 }
 const [turnX,,turnZ,turnEndX,turnY,turnEndZ]=landings[1].bounds;
 edge('x',turnEndX,turnZ,turnEndZ,turnY,-1,'turn-guard');
 edge('z',turnZ,turnX,turnEndX,turnY,1,'turn-guard');
 edge('z',turnEndZ,turnX,turnEndX,turnY,-1,'turn-guard');
 // Leave only the return flight's upper portal open; all lift sides stay closed.
 edge('x',stairWell.x0,stairWell.z0,lane2,floorY,-1,'upper-well-guard');
 edge('z',stairWell.z0,stairWell.x0,stairWell.x1,floorY,-1,'upper-well-guard');
 edge('z',stairWell.z1,stairWell.x0,stairWell.x1,floorY,1,'upper-well-guard');
 // The far edge is the room perimeter, not an upper-floor approach; the turn guard protects the physical landing below.
 for(const [x,dir] of [[liftWell.x0,-1],[liftWell.x1,1]])edge('x',x,liftWell.z0,liftWell.z1,floorY,dir,'lift-well-guard');
 for(const [z,dir] of [[liftWell.z0,-1],[liftWell.z1,1]])edge('z',z,liftWell.x0,liftWell.x1,floorY,dir,'lift-well-guard');
 const solid=[],lines=[];
 for(const {bounds:[x,y,z,X,Y,Z]} of [...tiles,...walls,...stairs,...landings,...guards]){
  const p=[[x,y,z],[X,y,z],[X,Y,z],[x,Y,z],[x,y,Z],[X,y,Z],[X,Y,Z],[x,Y,Z]];
  for(const [a,b,c,d] of [[0,3,2,1],[4,5,6,7],[0,4,7,3],[1,2,6,5],[0,1,5,4],[3,7,6,2]])solid.push(...p[a],...p[b],...p[c],...p[a],...p[c],...p[d]);
 }
 for(const [p,q] of frame)lines.push(...p,...q);
 return {solidPositions:new Float32Array(solid),linePositions:new Float32Array(lines),floorY,tiles,walls,stairs,landings,guards,frame,stairWell,liftWell,normalCorridor:{minX:-side,maxX:side,entranceZ:CORRIDOR_ENTRANCE.z,exitZ:CORRIDOR_ENTRANCE.z+CORRIDOR_PASSAGE.length},referenceRoom:HOLODECK_ROOM,traversable:false};
}
