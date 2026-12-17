import { DHD, GATE_PLANE, GATE_ROOM } from './holodeck-gate-room-v1.mjs';
import { gateRoomPointToWorld } from './holodeck-multi-region-collision-v1.mjs';

export const dialVertices = () => {
  const {x,y,z,halfWidth:w,halfHeight:h}=DHD;
  const a=[x-w,y-h,z,0,0], b=[x+w,y-h,z,1,0], c=[x+w,y+h,z,1,1], d=[x-w,y+h,z,0,1];
  return new Float32Array([...a,...b,...c,...a,...c,...d]);
};

export function gateRoomGeometry(phase) {
  const a=[];
  const tri=(p,q,r,c)=>a.push(...p,...c,...q,...c,...r,...c);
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
  box(0,-.06,(frontZ+backZ)/2,roomW*2,.1,backZ-frontZ,[.17,.24,.29]);
  box(0,height+.04,(frontZ+backZ)/2,roomW*2,.1,backZ-frontZ,[.09,.145,.18]);
  for(const sign of [-1,1]) {
    box(sign*roomW,1.7,-2.5,.13,3.4,9,[.14,.22,.28]);
    box(sign*3.93,1.08,-3.5,.09,.032,7,[.25,.59,.66]);
    box(sign*3.93,.20,-2.5,.08,.18,9,[.075,.11,.13]);
    box(sign*3.61,3.32,-3,.05,.035,6,[.42,.67,.69]);
    for(let i=0;i<4;i++) box(sign*3.85,1.7,-i*2,.08,3.40,.24,[.09,.15,.18]);
  }
  // Parallax-neutral painted lookout only. The separate O'Neill mesh remains
  // independent and is not shipped or modified by this prototype.
  box(0,1.78,-6.94,7.9,3.3,.09,[.052,.115,.18]);
  const lookout=(x,y)=>{const bend=.16*(x/3.33)**2;return [x,y+bend,-6.86];};
  for(let j=0;j<64;j++){
    const left=-3.33+j*6.66/64,right=left+6.66/64;
    for(let k=0;k<9;k++){
      const b=.56+k*.265,t=b+.265;
      const c=k<3?[.11+(j%5)*.008,.22+(k%2)*.028,.14]:[.07,.18+k*.008,.27+k*.011];
      quad(lookout(left,b),lookout(right,b),lookout(right,t),lookout(left,t),c);
    }
  }
  for(const sign of [-1,1]){
    box(sign*3.40,1.69,-6.72,.17,2.84,.10,[.18,.3,.36]);
    box(sign*1.71,1.69,-6.72,.09,2.84,.10,[.13,.25,.30]);
  }
  box(0,.39,-6.72,6.88,.16,.10,[.18,.30,.36]); box(0,3.11,-6.72,6.88,.16,.10,[.18,.30,.36]);
  for(let i=0;i<14;i++){
    const zz=-.45-i*.44;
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
export function appendGateRoomToHolodeckGeometry(g, phase='idle') {
  const mesh=gateRoomGeometry(phase==='armed'?'armed':'idle');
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
      g.normals.push(...n.map(x=>x/size));g.emissions.push(0);g.texCoords.push(0,0);
    }
  }
  return g;
}
