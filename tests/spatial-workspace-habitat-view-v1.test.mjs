import assert from 'node:assert/strict';
import {HABITAT_ENDCAP_VIEW,gateRoomGeometry,sharedCylinderViewportGeometry} from '../apps/spatial-bridge/gate-room-geometry-v1.mjs';
import {gateRoomPointToWorld} from '../apps/spatial-bridge/holodeck-multi-region-collision-v1.mjs';
import {ONEILL_CYLINDER_VIEWPORTS,HOLODECK_ROOM} from '../apps/spatial-bridge/holodeck-layout-v1.mjs';
const {positions,colors}=sharedCylinderViewportGeometry();
assert.equal(positions.length,colors.length);
assert.equal(positions.length%9,0);
assert(positions.every(Number.isFinite) && colors.every(Number.isFinite));
const material=(p,c)=>[...p,...c].map(v=>v.toFixed(3)).join(',');
const vertices=new Set(); const counts={};
for(let i=0;i<positions.length;i+=3) vertices.add(material(positions.slice(i,i+3),colors.slice(i,i+3)));
const g=gateRoomGeometry('idle'); let common=0;
for(let i=0;i<g.length;i+=6){
  const [x,y,z,r,b,c]=g.slice(i,i+6);
  if(z< HABITAT_ENDCAP_VIEW.nearZ+.10 && vertices.has(material(gateRoomPointToWorld(x,y,z),[r,b,c])))common++;
}
assert(common>10000,'Gate vista is a strict subset of the one world drawn by the side apertures');
for(const key of ['left','right']){
  const {position:[x,y,z],size:[,h,w]}=ONEILL_CYLINDER_VIEWPORTS[key],s=Math.sign(x);
  const clip=(eye,point)=>{
    const dir=point[0]-eye[0]; if(dir*s<=0)return false;
    const t=(x-eye[0])/dir;
    return t>0 && t<1 && Math.abs(eye[1]+t*(point[1]-eye[1])-y)<=h/2&&Math.abs(eye[2]+t*(point[2]-eye[2])-z)<=w/2;
  };
  const eye=[0,1.6,-2];
  assert(clip(eye,[x*2,1.6,-2]));
  assert(!clip(eye,[x*2,1.6,2*(z-w/2-.15)-eye[2]]));
  assert(!clip(eye,[x*2,5,-2]));
  assert(!clip(eye,[-x*2,1.6,-2]));
  let n=0,canal=0; for(let i=0;i<positions.length;i+=9){
    if([positions[i],positions[i+3],positions[i+6]].some(v=>(v-x)*s>0))n+=3;
    for(let j=0;j<9;j+=3) {
      if(clip(eye,positions.slice(i+j,i+j+3)) && colors[i+j]===.10 && colors[i+j+1]===.55)canal++;
    }
  }
  assert(canal>=6,'eye ray must reach visible side canal triangles');
  assert(n<9500,'bounded per-window upload');
  counts[key]={visibleCanalVertices:canal,windowVertices:n};
}
// Axial window must sample real world vertices beyond its front plane.
const front=ONEILL_CYLINDER_VIEWPORTS.center;
const [cx,cy,cz]=front.position,[,fh,fw]=front.size;
assert.equal(fw,1.6*HOLODECK_ROOM.halfWidth);
const frontClip=(eye,point)=>{
  const dir=point[2]-eye[2]; if(dir>=0)return false;
  const t=(cz-eye[2])/dir;
  return t>0&&t<1&&Math.abs(eye[1]+t*(point[1]-eye[1])-cy)<=fh/2&&
    Math.abs(eye[0]+t*(point[0]-eye[0])-cx)<=fw/2;
};
for(const eye of [[-.032,1.6,-2],[.032,1.6,-2],[3,1.3,-7]]){
  const p=[eye[0],eye[1],cz-30];
  assert(frontClip(eye,p)); assert(!frontClip(eye,[eye[0],eye[1],cz+1]));
  const t=(cz-eye[2])/(p[2]-eye[2]);
  for(const sign of [-1,1]) assert(!frontClip(eye,[eye[0]+(cx+sign*(fw/2+.15)-eye[0])/t,p[1],p[2]]));
  let visible=0,near=0,far=0,maxDepth=0;
  for(let i=0;i<positions.length;i+=3)if(frontClip(eye,positions.slice(i,i+3))){
    const depth=cz-positions[i+2]; visible++; maxDepth=Math.max(maxDepth,depth);
    if(depth<5)near++; if(depth>20)far++;
  }
  assert(visible>100,'actual shared habitat geometry is visible from the axial window');
  assert(near>0 && far>0 && maxDepth>=30,'axial window exposes both nearby terrain and cylinder geometry at meaningful depth');
}
console.log({common,combinedVertices:positions.length/3,counts});

// Test the rendered sphere's actual triangles against the pressure aperture
// from several seated/standing eye positions, without a browser or asset.
const A=HABITAT_ENDCAP_VIEW, capZ=A.nearZ-A.axialStep*A.sections;
const earth=[A.earthX,A.earthY,capZ-A.earthDepth];
const samples=[];
for(let i=0;i<g.length;i+=6) {
  const p=Array.from(g.slice(i,i+3));
  const distance=Math.hypot(...p.map((v,k)=>v-earth[k]));
  if(Math.abs(distance-A.earthRadius)<1e-4) samples.push(p);
}
assert(samples.length>=2000 && samples.length<2500,'bounded full sphere at the real scene position');
assert(samples.every(p=>p[2]<capZ),'no Earth vertices penetrate the pressure window');
const insideClearAperture=(eye,p)=>{
  const t=(capZ-eye[2])/(p[2]-eye[2]);
  const at=p.map((v,i)=>eye[i]+t*(v-eye[i]));
  // Conservative inscribed radius of the polygonal pressure rim.
  return t>0 && t<1 && Math.hypot(at[0],at[1]-A.axisY)<
    (A.shellRadius-A.rimInset)*Math.cos(Math.PI/32);
};
for(const eye of [[0,1.6,-2],[-3.4,1.3,-4],[3.4,1.75,-5.8]]){
  assert(samples.every(p=>insideClearAperture(eye,p)),'Earth sits completely behind the sealed clear aperture');
  assert(!insideClearAperture(eye,[23,3,earth[2]]),'off-axis control hits rim/outer shell instead of the aperture');
}
assert(g.some((v,i)=>i%6===2 && Math.abs(v-(capZ-A.spaceDepth))<1e-5),'far space lies behind the Earth position');
