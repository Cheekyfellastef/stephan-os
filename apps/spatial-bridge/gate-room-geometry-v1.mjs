import { appendVirtualPrinterScenery } from './spatial-virtual-printer-placed-v1.mjs';
import { DHD, GATE_PLANE, GATE_ROOM, GATE_WINDOW } from './holodeck-gate-room-v1.mjs';
import { gateRoomPointToWorld } from './holodeck-multi-region-collision-v1.mjs';
import { CORRIDOR_PASSAGE } from './holodeck-corridor-integration-v1.mjs';
import { HOLODECK_ROOM } from './holodeck-layout-v1.mjs';

export const dialVertices = () => {
  const {x,y,z,halfWidth:w,halfHeight:h}=DHD;
  const a=[x-w,y-h,z,0,0], b=[x+w,y-h,z,1,0], c=[x+w,y+h,z,1,1], d=[x-w,y+h,z,0,1];
  return new Float32Array([...a,...b,...c,...a,...c,...d]);
};

// Gate-local coordinates for the far axial pressure-window model.
export const HABITAT_ENDCAP_VIEW = Object.freeze({
  shellRadius:24, axisY:23.30, nearZ:GATE_ROOM.frontZ-.10, axialStep:2.45, sections:15,
  rimInset:.64, spaceDepth:5.75, earthRadius:3.05,
  earthX:-4.4, earthY:5.75, earthDepth:3.43,
});

function drawCylinderInterior({quad,tri,box},startSection=0) {

  // Gate-local sample from inside one fixed cylinder. The axial ground,
  // river, terraces, ribs and bridge share world depths (no viewport image).

  const {shellRadius:R,axisY,nearZ,axialStep,sections,rimInset:glassInset,spaceDepth,earthRadius:radius,earthX,earthY,earthDepth}=HABITAT_ENDCAP_VIEW;
  const bands=32;
  const axialZ=i=>nearZ-i*axialStep;
  const curve=(t,z,inset=0)=>[(R-inset)*Math.sin(t),axisY-(R-inset)*Math.cos(t),z];
  const centerline=i=>.10*Math.sin(i*.41)+.035*Math.sin(i*.88);
  const fields=[[.27,.45,.25],[.39,.54,.26],[.22,.42,.28],[.53,.56,.32],[.30,.48,.31]];
  const sky=[[.51,.68,.80],[.62,.77,.86],[.72,.83,.86]];
  const riverWidth=.083;
  const bank=(t,i)=>curve(t,axialZ(i),.155);
  for(let j=startSection;j<sections;j++){
    const z0=axialZ(j),z1=axialZ(j+1);
    for(let i=0;i<bands;i++){
      const a=(i-bands/2)*Math.PI*2/bands,b=a+Math.PI*2/bands;
      const m=(a+b)*.5;
      const c=Math.abs(m)<1.18
        ? fields[((i+Math.floor(j/2)*3)%fields.length+fields.length)%fields.length].map((v,k)=>j<0?v*.40+[.20,.36,.26][k]*.60:v)
        : sky[(i+2)%sky.length];
      quad(curve(a,z0),curve(b,z0),curve(b,z1),curve(a,z1),c);
      if(j%5===4){
        const p=curve(a,z1+.20,.16),q=curve(b,z1+.20,.16);
        quad(p,q,curve(b,z1,.16),curve(a,z1,.16),[.47,.59,.67]);
      }
      if(Math.abs(m)<1.12 && Math.abs(m)>.25){
        const width=.013;
        quad(curve(a+.035,z0,.16),curve(a+.035+width,z0,.16),
          curve(a+.035+width,z1,.16),curve(a+.035,z1,.16),[.67,.69,.44]);
      }
    }
    // Around the Holodeck (negative axial stations), show populated
    // terraces rather than wrapping a crop of the Gate Room's distant view.
    if (j>=-12 && j<=-2) for (const sign of [-1,1]) {
      const channel=i=>sign*(.52+.037*Math.cos(i*.76+sign*.46));
      const surface=(i,a,h=.195)=>curve(a,axialZ(i),h);
      const strip=(from,to,color,h)=>{
        quad(surface(j,from(j),h),surface(j,to(j),h),
          surface(j+1,to(j+1),h),surface(j+1,from(j+1),h),color);
      };
      strip(i=>channel(i)-.029,i=>channel(i)+.029,[.38,.59,.52],.205);
      strip(i=>channel(i)-.023,i=>channel(i)+.023,[.10,.55,.69],.225);
      strip(i=>channel(i)-.010,i=>channel(i)-.006,[.33,.74,.81],.245);
      const track=sign*(sign<0?.65:.40);
      strip(()=>track-.012,()=>track+.012,[.56,.62,.63],.46);
      strip(()=>track-.004,()=>track+.004,[.77,.84,.77],.485);
      const [x,y,zz]=surface(j,track,.30);
      box(x,y,zz,.10,.48,.13,[.51,.59,.57]);
      if ((j + (sign<0 ? 0 : 1)) % 3===0) {
        const [x,y,zz]=surface(j,channel(j),.32);
        box(x,y,zz,1.93,.10,.48,[.65,.69,.59]);
      }
      // Small rooftop clusters demonstrate that a lateral move resolves
      // foreground structures, water and farther crops at different rates.
      const plan=sign<0 ? [.34,.47,.73] : [.33,.61,.78];
      for (let row=0;row<plan.length;row++){
        const t=sign*plan[row],z=z0-.42-row*.36;
        if ((j+row+sign)%3===0 || (row===1 && j%3!==0)) continue;
        const [x,y,zz]=curve(t,z,.20);
        const h=.21+((j+14+row*3)%5)*.11;
        box(x,y+h*.22,zz,.43,h,.55,[.60,.65,.60]);
        box(x,y+h*.75,zz,.31,.055,.42,[.42,.65,.67]);
      }
      // Sparse cultivation furrows avoid overlapping the sloping terrain.
      for (const [row,theta] of [.275,.68,.85,.94].entries()){
        const a=sign*(theta+.012*Math.sin(j+row)),t=a+.023*sign;
        const perspective=curve(a,z0,.21),near=curve(t,z0,.21),
          far=curve(t,z1+.3,.21),end=curve(a,z1+.3,.21);
        quad(perspective,near,far,end,row%2?[.53,.60,.39]:[.41,.53,.37]);
      }
    }
    const a=centerline(j),b=centerline(j+1);
    quad(bank(a-riverWidth,j),bank(a+riverWidth,j),bank(b+riverWidth,j+1),bank(b-riverWidth,j+1),[.06,.52,.77]);
    quad(bank(a+.038,j),bank(a+.050,j),bank(b+.050,j+1),bank(b+.038,j+1),[.25,.74,.86]);
    // Transit viaduct on one bank; its nearest posts shift against the far endcap.
    const rail=(i,offset)=>curve(-.20+offset,axialZ(i),.35);
    quad(rail(j,-.015),rail(j,.015),rail(j+1,.015),rail(j+1,-.015),[.71,.70,.59]);
    const [x,y,z]=rail(j,0);
    box(x,y-.22,z,.11,.46,.11,[.48,.57,.57]);
    for (const sign of [-1,1]) {
      const t=sign*(.27+(j%4)*.045);
      const [x,y,z]=curve(t,z0,.02), h=.3+((j%3+3)%3)*.17;
      box(x,y+h*.49,z,.52,h,.64,[.64,.69,.60]);
      box(x,y+h,z,.58,.04,.7,[.43,.63,.67]);
    }
  }
  // Bridge over the same continuous river, followed by a recessed endcap.
  const bridgeZ=axialZ(5),bridgeX=R*Math.sin(centerline(5));
  box(bridgeX,.30,bridgeZ,5.30,.12,.66,[.70,.74,.71]);
  for(const sign of [-1,1]) box(bridgeX,.47,bridgeZ+sign*.29,5.28,.035,.035,[.73,.85,.85]);
  const capZ=axialZ(sections);
  // The co-rotating glazed endcap is represented by an opaque pressure-rim
  // and a clear aperture. Space and the Earth mesh lie behind that plane.
  const spaceZ=capZ-spaceDepth;
  for(let i=0;i<bands;i++){
    const a=i*Math.PI*2/bands,b=(i+1)*Math.PI*2/bands;
    quad(curve(a,capZ),curve(b,capZ),curve(b,capZ,glassInset),curve(a,capZ,glassInset),[.35,.49,.60]);
    quad(curve(a,capZ,.43),curve(b,capZ,.43),curve(b,capZ,.55),curve(a,capZ,.55),[.56,.76,.84]);
    tri([0,axisY,spaceZ],curve(a,spaceZ,glassInset),curve(b,spaceZ,glassInset),[.018,.033,.072]);
  }
  // A few deterministic stars are actual distant positions, not a window image.
  for(let i=0;i<72;i++){
    const x=((i*137)%467-233)/10,y=axisY+((i*191)%433-216)/10;
    if(Math.hypot(x,y-axisY)>R-1.3)continue;
    const r=i%9===0?.064:.032;
    const l=(i%5)*.072;
    quad([x-r,y,spaceZ+.04],[x,y-r,spaceZ+.04],
      [x+r,y,spaceZ+.04],[x,y+r,spaceZ+.04],[.46+l,.63+l,.81+l*.45]);
  }
  const earth=[earthX,earthY,capZ-earthDepth], globeWidth=26,globeHeight=16;
  const point=(p,t)=>{
    const a=Math.cos(p);
    return [earth[0]+radius*Math.sin(t)*a,earth[1]+radius*Math.sin(p),earth[2]+radius*Math.cos(t)*a];
  };
  const ellipse=(t,p,x,y,w,h)=>((t-x)/w)**2+((p-y)/h)**2;
  for(let i=0;i<globeHeight;i++)for(let j=0;j<globeWidth;j++){
    const l=-Math.PI/2+i*Math.PI/globeHeight,h=l+Math.PI/globeHeight;
    const a=-Math.PI+j*2*Math.PI/globeWidth,b=a+2*Math.PI/globeWidth;
    const p=(l+h)/2,t=(a+b)/2;
    const distortion=.08*Math.sin(11*t+4*p)+.045*Math.cos(19*p-5*t);
    const land=Math.min(
      ellipse(t,p,-.06,.22,.34,.55), ellipse(t,p,-.32,.61,.50,.16),
      ellipse(t,p,.54,.60,.54,.34), ellipse(t,p,.73,.29,.40,.19),
      ellipse(t,p,-.94,.52,.32,.29),ellipse(t,p,-1.07,-.22,.22,.43),
      ellipse(t,p,1.00,-.55,.21,.15),ellipse(t,p,-2.68,.24,.33,.39)
    )<1+distortion;
    const ice=Math.abs(p)>1.19;
    const cloud=Math.sin(10*p+2.3*Math.cos(3*t))+Math.sin(11*t+4*p)*.39;
    const light=.39+.61*Math.max(0,.42*Math.sin(p)+.84*Math.cos(t)*Math.cos(p)-.31*Math.sin(t)*Math.cos(p));
    const base=ice?[.68,.83,.91]:land?(p>-.02 && p<.38?[.54,.54,.30]:[.22,.49,.30]):[.05,.32,.68];
    const limb=Math.max(0,.5-Math.cos(t)*Math.cos(p));
    const c=base.map((v,k)=>(v+(cloud>.93?[.33,.31,.29][k]:0))*light+limb*[.035,.13,.30][k]);
    // Skip pole degeneracies while retaining a closed sphere.
    if(i>0)tri(point(l,a),point(l,b),point(h,b),c);
    if(i<globeHeight-1)tri(point(l,a),point(h,b),point(h,a),c);
  }
}
// Both apertures read the same unmirrored cylinder at earlier axial stations.
export function sharedCylinderViewportGeometry() {
  const positions=[],colors=[];
  const tri=(a,b,c,color)=>{
    for(const [x,y,z] of [a,b,c]) {
      positions.push(...gateRoomPointToWorld(x,y,z)); colors.push(...color);
    }
  };
  const quad=(a,b,c,d,color)=>{tri(a,b,c,color);tri(a,c,d,color);};
  const box=(x,y,z,w,h,d,c)=>{
    const l=x-w/2,r=x+w/2,b=y-h/2,t=y+h/2,f=z-d/2,k=z+d/2;
    const p=[[l,b,f],[r,b,f],[r,t,f],[l,t,f],[l,b,k],[r,b,k],[r,t,k],[l,t,k]];
    for(const [i,j,k,n,f] of [[0,1,2,3,.68],[4,5,6,7,1],[0,4,7,3,.76],[1,5,6,2,.81],[3,2,6,7,1.22],[0,1,5,4,.58]])
      quad(p[i],p[j],p[k],p[n],c.map(v=>v*f));
  };
  const startZ=gateRoomPointToWorld(0,0,HABITAT_ENDCAP_VIEW.nearZ)[2];
  const firstSection=Math.min(-15,Math.floor((HOLODECK_ROOM.frontZ-30-startZ)/HABITAT_ENDCAP_VIEW.axialStep));
  drawCylinderInterior({quad,tri,box},firstSection);
  return {positions,colors};
}

export function gateRoomGeometry(phase, emissionMarks, previewShaft=false, legacyAxial=true) {
  const a=[];
  let emission=0;
  const tri=(p,q,r,c)=>{
    a.push(...p,...c,...q,...c,...r,...c);
    emissionMarks?.push(emission,emission,emission);
  };
  const quad=(p,q,r,s,c)=>{tri(p,q,r,c);tri(p,r,s,c);};
  const box=(x,y,z,w,h,d,c)=>{
    const l=x-w/2,r=x+w/2,b=y-h/2,t=y+h/2,f=z-d/2,k=z+d/2;
    const p=[[l,b,f],[r,b,f],[r,t,f],[l,t,f],[l,b,k],[r,b,k],[r,t,k],[l,t,k]];
    const shade=f=>c.map(v=>v*f);
    for(const [i,j,k,n,f] of [[0,1,2,3,.68],[4,5,6,7,1],[0,4,7,3,.76],[1,5,6,2,.81],[3,2,6,7,1.22],[0,1,5,4,.58]])
      quad(p[i],p[j],p[k],p[n],shade(f));
  };
  const z=GATE_PLANE.z, cy=1.47, point=(radius,t,depth=z)=>[radius*Math.cos(t),cy+radius*Math.sin(t),depth];
  const ring=(outer,inner,front,back,c,segments=96)=>{
    for(let i=0;i<segments;i++){
      const t=i*2*Math.PI/segments, u=(i+1)*2*Math.PI/segments;
      const p=point(outer,t,front),q=point(outer,u,front),r=point(inner,u,front),s=point(inner,t,front);
      const k=point(outer,t,back),m=point(outer,u,back),n=point(inner,u,back),o=point(inner,t,back);
      const bright=.72+.24*Math.sin(t)**2+.08*(i%4===0);
      quad(p,q,r,s,c.map(v=>v*bright));quad(p,k,m,q,c.map(v=>v*.6));
      quad(s,r,n,o,c.map(v=>v*.8));quad(k,m,n,o,c.map(v=>v*.65));
    }
  };
  const {halfWidth:roomW,frontZ,backZ,height}=GATE_ROOM;
  // Seal the Gate Room entrance at the same passage plane as collision. Its
  // only opening is the continuous corridor's clear cross section.
  const doorwayHalf = CORRIDOR_PASSAGE.width / 2 - 0.1;
  const doorwayTop = CORRIDOR_PASSAGE.height;
  const entranceColor = [.14,.22,.28];
  const entranceWall = (left,right,bottom,top,z=backZ) =>
    quad([left,bottom,z],[left,top,z],[right,top,z],[right,bottom,z],entranceColor);
  entranceWall(-roomW,-doorwayHalf,0,height);
  entranceWall(doorwayHalf,roomW,0,height);
  // The tiny room-side setback keeps the header face off the coplanar edge
  // of the recessed passage cornice without reducing the clear opening.
  entranceWall(-doorwayHalf,doorwayHalf,doorwayTop,height,backZ-.01);
  if(!previewShaft)box(0,-.06,(frontZ+backZ)/2,roomW*2,.1,backZ-frontZ,[.17,.24,.29]);
  if(!previewShaft)box(0,height+.04,(frontZ+backZ)/2,roomW*2,.1,backZ-frontZ,[.13,.20,.25]);
  const roomMidZ=(frontZ+backZ)/2, roomLength=backZ-frontZ;
  for(const sign of [-1,1]) {
    box(sign*roomW,1.7,roomMidZ,.13,3.4,roomLength,[.14,.22,.28]);
    box(sign*(roomW-.07),1.08,-3.5,.09,.032,7,[.25,.59,.66]);
    box(sign*(roomW-.07),.20,roomMidZ,.08,.18,roomLength,[.075,.11,.13]);
    box(sign*(roomW-.39),3.32,-3,.05,.035,6,[.42,.67,.69]);
    for(let i=0;i<4;i++) box(sign*(roomW-.15),1.7,-i*2,.08,3.40,.24,[.09,.15,.18]);
  }
  // A closed room front with one genuinely open 3D viewport. The solid
  // surround, sill and mullions depth-occlude the exterior when you sidestep.
  const {halfWidth:windowHalf,sill,head,z:windowZ}=GATE_WINDOW;
  const mullionZ=windowZ+.15;
  const front=[.12,.22,.29];
  box(-(roomW+windowHalf)/2,height/2,windowZ,roomW-windowHalf,height,.14,front);
  box((roomW+windowHalf)/2,height/2,windowZ,roomW-windowHalf,height,.14,front);
  box(0,sill/2,windowZ,windowHalf*2,sill,.14,front);
  box(0,(height+head)/2,windowZ,windowHalf*2,height-head,.14,front);
  for(const x of [-windowHalf,-windowHalf/2,0,windowHalf/2,windowHalf])box(x,(head+sill)/2,mullionZ,.075,head-sill,.12,[.22,.39,.45]);
  box(0,sill,mullionZ,windowHalf*2+.12,.11,.23,[.20,.36,.43]);box(0,head,mullionZ,windowHalf*2+.12,.10,.18,[.20,.36,.43]);

  emission=1;
  if(legacyAxial!==false)drawCylinderInterior({quad,tri,box});
  emission=0;

  // Practical light housings and emissive strips, kept out of the viewport.
  for(const x of [-2.52,2.52]){
    box(x,3.26,-2.55,.36,.12,7.9,[.12,.22,.30]);
    emission=1;
    box(x,3.19,-2.55,.16,.025,7.55,[.63,.89,1.0]);
    emission=0;
  }
  for(const x of [-windowHalf+.02,windowHalf-.02]){
    box(x,1.76,frontZ+.32,.14,2.6,.14,[.15,.27,.35]);
    emission=1;box(x,1.76,frontZ+.41,.045,2.25,.02,[.30,.71,.90]);emission=0;
  }
  for(let i=0;i<14;i++){
    const zz=backZ-.65+(z+.48-(backZ-.65))*i/13;
    for(const x of [-1.04,1.04]) box(x,.007,zz,.045,.006,.22,[.63,.40,.16]);
  }
  ring(1.61,1.31,z+.1,z-.12,[.43,.51,.55]);
  ring(1.49,1.44,z+.125,z+.101,[.10,.29,.36]);
  ring(1.35,1.325,z+.132,z+.12,phase==='armed'?[.32,1,1]:[.15,.41,.45]);
  const nine=9;
  for(let i=0;i<nine;i++){
    const t=(i/nine)*2*Math.PI+Math.PI/2, p=point(1.52,t,z+.14);
    box(...p,.12,.12,.033,phase==='armed'?[.96,.57,.19]:[.35,.29,.22]);
  }
  if(phase==='armed'){
    // Thin translucent effect deliberately omitted: opaque, soft state
    // lines keep both eyes readable without flashes or shader animation.
    for(let i=0;i<8;i++){
      const y=.4+i*.26, w=Math.sqrt(1.27**2-(y-cy)**2)*1.9;
      box(0,y,z-.10,w,.012,.006,[.15,.47,.58]);
    }
  }
  for(const x of [-1.32,1.32]) box(x,.19,z,.51,.40,.51,[.36,.42,.45]);
  box(DHD.x,.48,DHD.z-.13,.45,.96,.40,[.29,.35,.39]);
  box(DHD.x,.07,DHD.z-.13,1.14,.13,.69,[.25,.32,.38]);
  box(DHD.x,DHD.y,DHD.z-.042,1.28,.72,.077,[.37,.46,.50]);
  return new Float32Array(a);
}

// Convert the original interleaved preview triangles into the existing room
// buffer layout. The same bounded geometry is shared by desktop and both eyes.
export function appendGateRoomToHolodeckGeometry(g, phase='idle', previewShaft=false, legacyAxial=true) {
  const lightMarks=[];
  const mesh=gateRoomGeometry(phase==='armed'?'armed':'idle',lightMarks,previewShaft===true,legacyAxial);
  if (mesh.length%18!==0) throw new Error('Gate Room triangle stride mismatch');
  for(let at=0;at<mesh.length;at+=18){
    const vertices=[0,6,12].map(i=>gateRoomPointToWorld(mesh[at+i],mesh[at+i+1],mesh[at+i+2]));
    const [a,b,c]=vertices;
    const u=b.map((v,i)=>v-a[i]),v=c.map((v,i)=>v-a[i]);
    const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
    const size=Math.hypot(...n);
    if(!vertices.flat().every(Number.isFinite)||!Number.isFinite(size)||size===0)continue;
    for(let i=0;i<3;i++){
      g.solidPositions.push(...vertices[i]);
      g.solidColors.push(...mesh.subarray(at+i*6+3,at+i*6+6));
      g.normals.push(...n.map(x=>x/size));g.emissions.push(lightMarks[at/6+i]);g.texCoords.push(0,0);
    }
  }
  if(!previewShaft) appendVirtualPrinterScenery(g);
  return g;
}
