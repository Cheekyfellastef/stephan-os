// Isolated #1717 virtual scene, no structural/physical design or locomotion integration.
import {createLivingDeckGeometryPrototype} from './living-deck-geometry-prototype.mjs';
const box=(x,y,z,X,Y,Z,kind)=>({bounds:[x,y,z,X,Y,Z],kind});
export const LOWER_SPANS=Object.freeze([[-10,-15,10,3],[-8,3,8,6.45],[-8,6.45,8,24.45]].map(Object.freeze));
export function createExpandedLivingDomePreview(){
 const old=createLivingDeckGeometryPrototype(),Y=old.floorY,eave=6.6,rise=7.2,roof=[],frame=[],tiles=[],walls=[],guards=[...old.guards];
 const stairWell={...old.stairWell,x1:6.60};
 const holes=[stairWell,old.liftWell];
 const spans=LOWER_SPANS;
 for(const [x,z,X,Z] of spans){
  const cuts=(l,h,keys)=>[l,...new Set(keys.filter(f=>f>l&&f<h)),h].sort((a,b)=>a-b);
  const xs=cuts(x,X,holes.flatMap(h=>[h.x0,h.x1])),zs=cuts(z,Z,holes.flatMap(h=>[h.z0,h.z1]));
  for(let i=1;i<xs.length;i++)for(let j=1;j<zs.length;j++){
   const [l,r]=xs.slice(i-1,i+1),[n,f]=zs.slice(j-1,j+1),a=(l+r)/2,b=(n+f)/2;
   if(!holes.some(h=>a>h.x0&&a<h.x1&&b>h.z0&&b<h.z1))tiles.push(box(l,Y-.16,n,r,Y,f,'upper-floor'));
  }
 }
 const rail=(x,z,X,Z,kind)=>guards.push(box(x,Y,z,X,Y+1.10,Z,kind));
 rail(stairWell.x1,stairWell.z0,stairWell.x1+.08,stairWell.z1,'expanded-stair-perimeter-guard');
 rail(old.stairWell.x1,stairWell.z0-.08,stairWell.x1,stairWell.z0,'expanded-stair-side-guard');
 rail(old.stairWell.x1,stairWell.z1,stairWell.x1,stairWell.z1+.08,'expanded-stair-side-guard');
 for(const [half,start,end] of [[10,-15,3],[8,3,24.45]]){
  for(const side of [-1,1]){
   const xx=side*half;
   walls.push(box(xx-(side>0?.12:0),Y,start,xx+(side<0?.12:0),eave,end,'dome-side-wall'));
   for(let z=start+.45;z<end-.4;z+=3.2){
    const a=side>0?xx-.30:xx,b=side>0?xx:xx+.30;
    walls.push(box(a,Y,z-.14,b,eave,z+.14,'virtual-perimeter-pilaster'));
   }
  }
 }
 walls.push(box(-10,Y,-15,10,eave,-14.88,'dome-front-wall'),box(-8,Y,24.33,8,eave,24.45,'dome-far-wall'));
 for(const [a,b] of [[-10,-8],[8,10]])walls.push(box(a,Y,2.88,b,eave,3,'dome-shoulder-wall'));
 const section=(w,z)=>Array.from({length:25},(_,i)=>{
  const t=Math.PI*i/24;return [w*Math.cos(t),eave+rise*Math.sin(t),z];
 });
 const tri=(a,b,c)=>{
  const u=b.map((v,i)=>v-a[i]),v=c.map((v,i)=>v-a[i]);
  if(Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])>1e-7)roof.push([a,b,c]);
 };
 const quad=(a,b,c,d)=>{tri(a,b,c);tri(a,c,d);};
 function shell(w,stations){
  const rows=stations.map(z=>section(w,z));
  for(const row of rows)for(let i=0;i<row.length-1;i++)frame.push([row[i],row[i+1]]);
  for(let j=1;j<rows.length;j++)for(let i=0;i<24;i++)quad(rows[j-1][i],rows[j-1][i+1],rows[j][i+1],rows[j][i]);
  for(let i of [4,8,12,16,20])for(let j=1;j<rows.length;j++)frame.push([rows[j-1][i],rows[j][i]]);
 }
 shell(10,[-15,-12,-9,-6,-3,0,3]);shell(8,[3,6.45,9.45,12.45,15.45,18.45,21.45,24.45]);
 const glassPanelCount=roof.length;
 // Solid end fans and the shoulder between coincident axial arch planes.
 for(const [w,z] of [[10,-15],[8,24.45]]){
  const a=section(w,z);for(let i=0;i<24;i++)tri([0,eave,z],a[i],a[i+1]);
 }
 const wide=section(10,3),narrow=section(8,3);
 for(let i=0;i<24;i++)quad(wide[i],wide[i+1],narrow[i+1],narrow[i]);
 return {...old,tiles,walls,guards,stairWell,frame,roof,glassPanelCount,footprint:spans,eave,apex:eave+rise,traversable:false};
}
